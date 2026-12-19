// Generic batch engine: manages a queue of files, renders input thumbnails +
// a per-file status list, runs a caller-supplied async `process` over each item
// sequentially, and bundles the outputs into a single ZIP download. Shared by
// the image and video batch workflows.
import { uiIcon } from "./uiKit";
import { logger } from "./logger";
import { formatBytes } from "./shared";
import { zipStore, type ZipEntry } from "./zip";
import { getOutputFolder, hasOutputFolder, onOutputFolderChange, saveFile, saveFiles } from "./outputFolder";

export type BatchStatus = "pending" | "processing" | "done" | "error";

export interface BatchItem {
  file: File;
  status: BatchStatus;
  progress: number; // 0..1 while processing
  /** What's running while processing (e.g. "Upscaling…"); default "Processing…". */
  step?: string;
  blob?: Blob;
  url?: string;
  outName?: string;
  error?: string;
}

export interface BatchEngineOptions {
  elements: {
    thumbs: HTMLElement;
    inputCount: HTMLElement;
    totalSize: HTMLElement;
    queue: HTMLElement;
    count: HTMLElement;
    processBtn: HTMLButtonElement;
    downloadAll: HTMLButtonElement;
  };
  zipName: string;
  /** Process button HTML for `n` files (icon + text). */
  processButtonLabel: (n: number) => string;
  /** Return a thumbnail src for the input file (blob: URLs are revoked on reset). */
  makeThumb?: (file: File) => Promise<string | null>;
  /** Alternative to `makeThumb`: render the whole input entry (e.g. audio name + length). */
  renderInputItem?: (file: File) => HTMLElement;
  /** Process one file; call onProgress(0..1, step?) to update its row (step: e.g. "Upscaling…"). */
  process: (file: File, onProgress: (p: number, step?: string) => void) => Promise<{ blob: Blob; outName: string }>;
}

export function createBatchEngine(opts: BatchEngineOptions) {
  const { elements: el, zipName, processButtonLabel, makeThumb, renderInputItem, process } = opts;
  let items: BatchItem[] = [];
  let thumbUrls: string[] = [];

  function revokeAll() {
    items.forEach((it) => it.url && URL.revokeObjectURL(it.url));
    thumbUrls.forEach((u) => u.startsWith("blob:") && URL.revokeObjectURL(u));
    thumbUrls = [];
  }

  function statusLabel(it: BatchItem): string {
    if (it.status === "pending") return "Pending";
    if (it.status === "processing") return `${it.step ?? "Processing…"} ${Math.round(it.progress * 100)}%`;
    if (it.status === "error") return `Error: ${it.error || "failed"}`;
    return it.blob ? formatBytes(it.blob.size) : "Done";
  }

  function renderQueue() {
    el.count.textContent = String(items.length);
    el.queue.innerHTML = "";
    items.forEach((it, i) => {
      const row = document.createElement("div");
      row.className = "ui-list-row batch-item";
      row.dataset.status = it.status;

      const name = document.createElement("span");
      name.className = "ui-list-name";
      name.textContent = it.file.name;

      const status = document.createElement("span");
      status.className = "ui-list-meta batch-item-status";
      status.textContent = statusLabel(it);

      row.append(name, status);

      if (it.status === "done" && it.url) {
        const dl = document.createElement("a");
        dl.className = "secondary outline ui-btn-sm";
        dl.role = "button";
        dl.innerHTML = uiIcon("download");
        dl.href = it.url;
        dl.download = it.outName || `output_${i}`;
        dl.append("Download");
        row.appendChild(dl);
      }
      el.queue.appendChild(row);
    });
    el.downloadAll.style.display = items.some((it) => it.status === "done") ? "" : "none";
  }

  async function renderInput(files: File[]) {
    el.thumbs.innerHTML = "";
    let total = 0;
    for (const f of files) total += f.size;
    el.inputCount.textContent = String(files.length);
    el.totalSize.textContent = formatBytes(total);

    for (const f of files) {
      if (renderInputItem) {
        el.thumbs.appendChild(renderInputItem(f));
        continue;
      }
      if (!makeThumb) continue;
      const img = document.createElement("img");
      img.className = "batch-thumb";
      img.alt = f.name;
      img.title = f.name;
      el.thumbs.appendChild(img);
      makeThumb(f)
        .then((src) => {
          if (src) {
            img.src = src;
            thumbUrls.push(src);
          }
        })
        .catch(() => {});
    }
  }

  async function processAll() {
    el.processBtn.setAttribute("aria-busy", "true");
    el.processBtn.disabled = true;
    for (const it of items) {
      it.status = "processing";
      it.progress = 0;
      it.step = undefined;
      renderQueue();
      try {
        const { blob, outName } = await process(it.file, (p, step) => {
          it.progress = p;
          if (step !== undefined) it.step = step;
          renderQueue();
        });
        if (it.url) URL.revokeObjectURL(it.url);
        it.blob = blob;
        it.url = URL.createObjectURL(blob);
        it.outName = outName;
        it.status = "done";
      } catch (err: any) {
        it.status = "error";
        it.error = err?.message || String(err);
        logger.error(`Batch item "${it.file.name}" failed:`, err);
      }
      renderQueue();
    }
    el.processBtn.removeAttribute("aria-busy");
    el.processBtn.disabled = false;
    const ok = items.filter((it) => it.status === "done").length;
    logger.log(`✅ Batch complete: ${ok}/${items.length} succeeded.`);
  }

  async function downloadAll() {
    const done = items.filter((it) => it.status === "done" && it.blob);
    if (!done.length) return;
    el.downloadAll.setAttribute("aria-busy", "true");
    el.downloadAll.disabled = true;
    try {
      // With an output folder, the files go straight in (no ZIP)
      if (hasOutputFolder()) {
        await saveFiles(done.map((it) => ({ blob: it.blob!, name: it.outName! })));
        return;
      }
      const seen = new Set<string>();
      const entries: ZipEntry[] = [];
      for (const it of done) {
        let name = it.outName!;
        if (seen.has(name)) {
          const dot = name.lastIndexOf(".");
          const n = entries.length;
          name = dot > 0 ? `${name.slice(0, dot)}_${n}${name.slice(dot)}` : `${name}_${n}`;
        }
        seen.add(name);
        entries.push({ name, data: new Uint8Array(await it.blob!.arrayBuffer()) });
      }
      const zip = zipStore(entries);
      await saveFile(zip, zipName);
      logger.log(`📦 Zipped ${entries.length} file(s) → ${formatBytes(zip.size)}.`);
    } catch (err: any) {
      logger.error("Failed to build zip:", err);
      alert(`Could not build the zip: ${err?.message || err}`);
    } finally {
      el.downloadAll.removeAttribute("aria-busy");
      el.downloadAll.disabled = false;
    }
  }

  el.processBtn.addEventListener("click", () => void processAll());
  el.downloadAll.addEventListener("click", () => void downloadAll());
  // With an output folder the files are saved one by one, not zipped
  const zipLabel = el.downloadAll.innerHTML.trim();
  const syncDownloadAllLabel = () =>
    (el.downloadAll.innerHTML = getOutputFolder().directory ? `${uiIcon("download")}Save All to Folder` : zipLabel);
  onOutputFolderChange(syncDownloadAllLabel);
  syncDownloadAllLabel();

  return {
    getFiles: () => items.map(item => item.file),
    isProcessing: () => el.processBtn.getAttribute("aria-busy") === "true",
    start(files: File[]) {
      revokeAll();
      items = files.map((file) => ({ file, status: "pending" as BatchStatus, progress: 0 }));
      el.processBtn.disabled = false;
      el.processBtn.innerHTML = processButtonLabel(items.length);
      void renderInput(files);
      renderQueue();
      logger.log(`Batch queued: ${items.length} file(s).`);
    },
    dispose() {
      revokeAll();
      items = [];
    },
    setActive() {
      /* no persistent playback */
    },
  };
}

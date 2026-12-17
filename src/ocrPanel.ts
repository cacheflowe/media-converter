// "Extract Text (OCR)" card for the image workspace (markup: templates/image.ts).
// Reads the displayed image's text, draws each line as a box over the preview
// (shown with the Text canvas tool), and copies or downloads the chosen lines:
// click a line to add or remove it, or drag across lines to select a region
// (Shift, Ctrl or ⌘ adds to the selection). With nothing selected, all text is used.

import { logger } from "./logger";
import { getOcrBackend, linesToText, readText, type OcrBox, type OcrLine } from "./ocr";
import { uiProgressEnd, uiProgressStart } from "./uiKit";

export type OcrImage = { source: CanvasImageSource; width: number; height: number };

export type OcrPanelOptions = {
  root: Document | ShadowRoot;
  /** The preview stage; the line boxes are laid over it, sized as a percentage of the image. */
  stage: HTMLElement;
  /** The image as displayed (after rotation), or null when none is loaded. */
  getImage: () => OcrImage | null;
  /** Base name for the downloaded .txt. */
  getFileName: () => string;
  /** Called when results arrive (true when any text was found). */
  onResults: (found: boolean) => void;
};

/** Pointer travel (CSS px) before a press becomes a region drag rather than a click. */
const DRAG_THRESHOLD = 4;

export function createOcrPanel({ root, stage, getImage, getFileName, onResults }: OcrPanelOptions) {
  const el = <T extends HTMLElement>(id: string) => {
    const found = root.getElementById(id);
    if (!found) throw new Error(`DOM element not found: #${id}`);
    return found as T;
  };
  const card = el<HTMLElement>("panel-img-ocr");
  const runButton = el<HTMLButtonElement>("img-ocr-run");
  const progress = el<HTMLProgressElement>("img-ocr-progress");
  const status = el<HTMLElement>("img-ocr-status");
  const results = el<HTMLElement>("img-ocr-results");
  const textLabel = el<HTMLElement>("img-ocr-text-label");
  const textArea = el<HTMLTextAreaElement>("img-ocr-text");
  const copyButton = el<HTMLButtonElement>("img-ocr-copy");
  const selectAllButton = el<HTMLButtonElement>("img-ocr-select-all");
  const selectNoneButton = el<HTMLButtonElement>("img-ocr-select-none");
  const downloadButton = el<HTMLButtonElement>("img-ocr-download");

  const layer = document.createElement("div");
  layer.className = "ocr-layer";
  layer.hidden = true;
  const marquee = document.createElement("div");
  marquee.className = "ocr-marquee";
  marquee.hidden = true;
  layer.append(marquee);
  stage.append(layer);

  let lines: OcrLine[] = [];
  let boxes: HTMLElement[] = [];
  const selected = new Set<number>();
  let size = { width: 1, height: 1 };
  let active = false;
  /** Bumped by every run and clear, so a stale run's results are dropped. */
  let runToken = 0;
  let drag: { start: { x: number; y: number }; clientX: number; clientY: number; additive: boolean; moved: boolean } | null =
    null;

  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const place = (element: HTMLElement, box: OcrBox) => {
    element.style.left = pct(box.x, size.width);
    element.style.top = pct(box.y, size.height);
    element.style.width = pct(box.width, size.width);
    element.style.height = pct(box.height, size.height);
  };

  function syncLayer() {
    layer.hidden = !active || !lines.length;
    stage.classList.toggle("is-text-mode", active);
  }

  function syncSelection() {
    boxes.forEach((box, i) => box.classList.toggle("is-selected", selected.has(i)));
    const chosen = selected.size ? lines.filter((_, i) => selected.has(i)) : lines;
    textArea.value = linesToText(chosen);
    const count = (n: number) => `${n} line${n === 1 ? "" : "s"}`;
    textLabel.textContent = selected.size
      ? `Selected text: ${selected.size} of ${count(lines.length)}`
      : `All text: ${count(lines.length)}`;
    selectNoneButton.disabled = !selected.size;
    selectAllButton.disabled = selected.size === lines.length;
  }

  function showResults(found: OcrLine[], image: OcrImage) {
    lines = found;
    size = { width: image.width, height: image.height };
    selected.clear();
    boxes = lines.map((line) => {
      const box = document.createElement("div");
      box.className = "ocr-box";
      box.title = line.text;
      place(box, line);
      return box;
    });
    layer.replaceChildren(...boxes, marquee);
    results.hidden = !lines.length;
    syncSelection();
    syncLayer();
  }

  function clear() {
    runToken++;
    lines = [];
    boxes = [];
    selected.clear();
    drag = null;
    marquee.hidden = true;
    layer.replaceChildren(marquee);
    results.hidden = true;
    textArea.value = "";
    status.textContent = "";
    progress.hidden = true;
    runButton.disabled = false;
    uiProgressEnd(card);
    syncLayer();
  }

  async function run() {
    const image = getImage();
    if (!image) return;
    const token = ++runToken;
    runButton.disabled = true;
    progress.hidden = false;
    uiProgressStart(card, progress);
    status.textContent = "Loading the OCR models…";
    const started = performance.now();
    try {
      const found = await readText(image.source, image.width, image.height, (message, fraction) => {
        if (token !== runToken) return;
        status.textContent = message;
        if (fraction !== undefined) progress.value = fraction;
      });
      if (token !== runToken) return;
      showResults(found, image);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      const backend = (await getOcrBackend()) === "webgpu" ? "WebGPU" : "CPU";
      if (token !== runToken) return;
      status.textContent = found.length
        ? `Found ${found.length} line${found.length === 1 ? "" : "s"} in ${seconds} s (${backend}). ` +
          "With the Text tool, click lines on the preview or drag across them to choose what to copy."
        : "No text found in this image.";
      logger.log(`OCR: ${found.length} lines in ${seconds} s (${backend})`);
      onResults(found.length > 0);
    } catch (error) {
      if (token !== runToken) return;
      logger.error("OCR failed:", error);
      status.textContent = `Text recognition failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      if (token === runToken) {
        runButton.disabled = false;
        progress.hidden = true;
        uiProgressEnd(card);
      }
    }
  }

  // --- Selecting lines on the preview ---

  const toImage = (e: PointerEvent) => {
    const rect = layer.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * size.width,
      y: ((e.clientY - rect.top) / rect.height) * size.height,
    };
  };
  const regionFrom = (a: { x: number; y: number }, b: { x: number; y: number }): OcrBox => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  });
  /** Lines the region covers: any horizontal overlap and at least half their height. */
  const linesIn = (region: OcrBox) =>
    lines.flatMap((line, i) => {
      const across = Math.min(line.x + line.width, region.x + region.width) - Math.max(line.x, region.x);
      const down = Math.min(line.y + line.height, region.y + region.height) - Math.max(line.y, region.y);
      return across > 0 && down >= line.height / 2 ? [i] : [];
    });
  /** The smallest line box under a point. */
  const lineAt = (point: { x: number; y: number }) => {
    let hit = -1;
    lines.forEach((line, i) => {
      const inside =
        point.x >= line.x && point.x <= line.x + line.width && point.y >= line.y && point.y <= line.y + line.height;
      if (inside && (hit < 0 || line.width * line.height < lines[hit].width * lines[hit].height)) hit = i;
    });
    return hit;
  };

  layer.addEventListener("pointerdown", (e) => {
    if (!active || e.button !== 0) return;
    e.preventDefault();
    layer.setPointerCapture(e.pointerId);
    drag = {
      start: toImage(e),
      clientX: e.clientX,
      clientY: e.clientY,
      additive: e.shiftKey || e.ctrlKey || e.metaKey,
      moved: false,
    };
  });

  layer.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) < DRAG_THRESHOLD) return;
    drag.moved = true;
    place(marquee, regionFrom(drag.start, toImage(e)));
    marquee.hidden = false;
  });

  layer.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const { start, additive, moved } = drag;
    drag = null;
    marquee.hidden = true;
    if (layer.hasPointerCapture(e.pointerId)) layer.releasePointerCapture(e.pointerId);
    if (moved) {
      if (!additive) selected.clear();
      for (const i of linesIn(regionFrom(start, toImage(e)))) selected.add(i);
    } else {
      const hit = lineAt(toImage(e));
      if (hit >= 0) {
        if (selected.has(hit)) selected.delete(hit);
        else selected.add(hit);
      } else if (!additive) {
        selected.clear();
      }
    }
    syncSelection();
  });

  layer.addEventListener("pointercancel", () => {
    drag = null;
    marquee.hidden = true;
  });

  // --- Card buttons ---

  runButton.addEventListener("click", () => void run());

  selectAllButton.addEventListener("click", () => {
    lines.forEach((_, i) => selected.add(i));
    syncSelection();
  });

  selectNoneButton.addEventListener("click", () => {
    selected.clear();
    syncSelection();
  });

  copyButton.addEventListener("click", async () => {
    const count = selected.size || lines.length;
    try {
      await navigator.clipboard.writeText(textArea.value);
    } catch {
      // Clipboard API unavailable (insecure context or denied): copy via the selection
      textArea.select();
      if (!document.execCommand("copy")) {
        status.textContent = "Couldn't reach the clipboard. The text is selected; press Ctrl+C (⌘C) to copy it.";
        return;
      }
    }
    status.textContent = `Copied ${count} line${count === 1 ? "" : "s"} to the clipboard.`;
  });

  downloadButton.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([linesToText(lines)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${getFileName().replace(/\.[^.]+$/, "") || "image"}-text.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return {
    clear,
    /** Shows the line boxes and takes pointer input (the Text canvas tool). */
    setActive(on: boolean) {
      active = on;
      if (!on) {
        drag = null;
        marquee.hidden = true;
      }
      syncLayer();
    },
    hasResults: () => lines.length > 0,
  };
}

export type OcrPanel = ReturnType<typeof createOcrPanel>;

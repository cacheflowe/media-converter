// Batch image processing: shared format/quality/resize settings applied to many
// images. Queue, thumbnails, and ZIP "Download all" are handled by the generic
// batch engine; this module supplies the image-specific settings + processor.
import { logger } from "./logger";
import { createBatchEngine } from "./batchShared";
import { drawResizedHighQuality, decodeImageFile, isHeicFile } from "./shared";
import { bindBgRemoveControls } from "./bgRemoveControls";
import { applyBackgroundFill, removeBackgroundCanvas } from "./backgroundRemoval";
import { getUpscaleBackend, upscaleCanvas, type UpscaleModelId } from "./upscaler";

type CreateImageBatchOptions = {
  root: Document | ShadowRoot;
};

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export function createImageBatchWorkflow({ root }: CreateImageBatchOptions) {
  const g = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;

  const outFormat = g<HTMLSelectElement>("batch-out-format");
  const quality = g<HTMLInputElement>("batch-quality");
  const qualityLabel = g<HTMLElement>("batch-quality-label");
  const enableResize = g<HTMLInputElement>("batch-enable-resize");
  const resizeControls = g<HTMLDivElement>("batch-resize-controls");
  const maxdimPreset = g<HTMLSelectElement>("batch-maxdim-preset");
  const maxdim = g<HTMLInputElement>("batch-maxdim");
  const enableUpscale = g<HTMLInputElement>("batch-enable-upscale");
  const upscaleModel = g<HTMLSelectElement>("batch-upscale-model");
  const upscaleStatus = g<HTMLElement>("batch-upscale-status");
  const bgRemove = bindBgRemoveControls(root, "batch", {
    warning: (fill) =>
      fill === "transparent" && outFormat.value === "image/jpeg"
        ? "JPEG does not support transparency. Switch Output Format to PNG, WebP, or AVIF — or choose a solid background fill."
        : null,
    onEnable: () => {
      if (bgRemove.fill.value === "transparent" && outFormat.value === "image/jpeg") {
        outFormat.value = "image/png";
        outFormat.dispatchEvent(new Event("change"));
      }
    },
  });
  enableUpscale.addEventListener("change", async () => {
    if (!enableUpscale.checked) return;
    if ((await getUpscaleBackend()) !== "webgpu") {
      upscaleStatus.textContent = "⚠️ WebGPU isn't available in this browser, so upscaling runs on the CPU and is very slow.";
    }
  });
  g<HTMLElement>("batch-privacy-found").textContent = "Every image is re-encoded without EXIF, GPS or XMP metadata.";

  function updateQualityLabel() {
    const isPng = outFormat.value === "image/png";
    qualityLabel.textContent = isPng ? "Lossless" : parseFloat(quality.value).toFixed(2);
    quality.disabled = isPng;
  }

  function activeMaxDim(): number | null {
    if (!enableResize.checked) return null;
    const m = parseInt(maxdim.value);
    return !Number.isNaN(m) && m > 0 ? m : null;
  }

  function computeOutputSize(w: number, h: number) {
    const maxDim = activeMaxDim();
    if (maxDim === null) return { w, h };
    const longest = Math.max(w, h);
    // Downscale only — never enlarge an image already within the limit.
    const factor = longest > maxDim ? maxDim / longest : 1;
    return { w: Math.max(1, Math.round(w * factor)), h: Math.max(1, Math.round(h * factor)) };
  }

  async function canvasToBlob(canvas: HTMLCanvasElement, mime: string, q?: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode failed"))), mime, q);
    });
  }

  // Settings wiring
  outFormat.addEventListener("change", () => {
    updateQualityLabel();
    bgRemove.sync();
  });
  quality.addEventListener("input", updateQualityLabel);
  enableResize.addEventListener("change", () => {
    resizeControls.style.display = enableResize.checked ? "block" : "none";
  });
  maxdimPreset.addEventListener("change", () => {
    if (maxdimPreset.value) maxdim.value = maxdimPreset.value;
  });
  maxdim.addEventListener("input", () => {
    if (maxdim.value !== maxdimPreset.value) maxdimPreset.value = "";
  });
  updateQualityLabel();

  const engine = createBatchEngine({
    elements: {
      thumbs: g("batch-thumbs"),
      inputCount: g("batch-input-count"),
      totalSize: g("batch-total-size"),
      queue: g("batch-queue"),
      count: g("batch-count"),
      processBtn: g<HTMLButtonElement>("batch-process-btn"),
      downloadAll: g<HTMLButtonElement>("batch-download-all"),
    },
    zipName: "media-converter-images.zip",
    processButtonLabel: (n) => `🖼️ Process All Images (${n})`,
    makeThumb: async (file) => {
      if (!isHeicFile(file)) return URL.createObjectURL(file);
      // <img> can't show HEIC outside Safari, so render a small decoded thumbnail
      const bitmap = await decodeImageFile(file);
      const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
      const canvas = drawResizedHighQuality(
        bitmap,
        bitmap.width,
        bitmap.height,
        Math.max(1, Math.round(bitmap.width * scale)),
        Math.max(1, Math.round(bitmap.height * scale)),
      );
      bitmap.close();
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.85);
      return URL.createObjectURL(blob);
    },
    process: async (file, onProgress) => {
      const bitmap = await decodeImageFile(file);
      try {
        // AI steps first (same order as the image workspace: upscale, then background), then the size cap
        let source: HTMLCanvasElement | ImageBitmap = bitmap;
        const upscale = enableUpscale.checked;
        const removeBg = bgRemove.isEnabled();
        const steps = Number(upscale) + Number(removeBg);
        let done = 0;
        const stepProgress = (step: string) => (message: string, fraction?: number) => {
          onProgress((done + (fraction ?? 0)) / (steps + 1), message.startsWith("Downloading") ? message.replace(/ \d+%$/, "") : step);
        };
        if (upscale) {
          const canvas = drawResizedHighQuality(bitmap, bitmap.width, bitmap.height, bitmap.width, bitmap.height);
          source = await upscaleCanvas(canvas, upscaleModel.value as UpscaleModelId, stepProgress("Upscaling…"));
          done++;
        }
        if (removeBg) {
          const canvas =
            source instanceof HTMLCanvasElement ? source : drawResizedHighQuality(bitmap, bitmap.width, bitmap.height, bitmap.width, bitmap.height);
          const cutout = await removeBackgroundCanvas(canvas, bgRemove.getModel(), stepProgress("Removing background…"));
          const { fill, color } = bgRemove.getImageFill();
          source = applyBackgroundFill(cutout, fill, color);
          done++;
        }
        onProgress(steps / (steps + 1), "Encoding…");
        const { w, h } = computeOutputSize(source.width, source.height);
        const canvas = drawResizedHighQuality(source, source.width, source.height, w, h);

        const mime = outFormat.value;
        const q = mime === "image/png" ? undefined : parseFloat(quality.value);
        let ext = MIME_EXT[mime] || "jpg";
        let blob: Blob;
        try {
          blob = await canvasToBlob(canvas, mime, q);
        } catch {
          logger.warn(`Format ${mime} unsupported for ${file.name}; falling back to JPEG.`);
          blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
          ext = "jpg";
        }

        const dot = file.name.lastIndexOf(".");
        const base = dot > 0 ? file.name.slice(0, dot) : file.name;
        // Name by the actual output longest side (downscale-only keeps it accurate).
        const suffix =
          (upscale ? "_2x" : "") + (removeBg ? "_nobg" : "") + (activeMaxDim() !== null ? `_${Math.max(w, h)}px` : upscale || removeBg ? "" : "_web_export");
        return { blob, outName: `${base}${suffix}.${ext}` };
      } finally {
        bitmap.close();
      }
    },
  });

  return { start: engine.start, dispose: engine.dispose, setActive: engine.setActive };
}

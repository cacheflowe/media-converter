// Batch video processing: shared codec/quality/resize/audio settings applied to
// many videos via sequential mediabunny conversions (with per-file progress).
// Queue, thumbnails, and ZIP "Download all" come from the generic batch engine.
import { logger } from "./logger";
import {
  Input,
  ALL_FORMATS,
  BlobSource,
  Output,
  BufferTarget,
  Conversion,
  type ConversionVideoOptions,
  type ConversionAudioOptions,
  type VideoCodec,
} from "mediabunny";
import { createBatchEngine } from "./batchShared";
import { createVideoThumbnail } from "./videoThumbnail";
import { bindBatchPrivacy, privacyTags } from "./privacy";
import { QUALITY_MAP, QUALITY_LABELS, QUALITY_RATE, populateVideoCodecs, videoOutputSpec } from "./shared";
import { bindBgRemoveControls } from "./bgRemoveControls";
import { createBackgroundMatter } from "./backgroundRemoval";
import { createBackgroundProcess, createFrameCompositor, transparencyProblem } from "./videoBackground";
import { createFrameUpscaler, OUTPUT_SCALE, type UpscaleModelId } from "./upscaler";
import { createUpscaleProcess, type UpscaleResizeTarget } from "./videoUpscale";
import { bindEnhanceControls, setupVoiceEnhance } from "./voiceEnhance";

type CreateVideoBatchOptions = {
  root: Document | ShadowRoot;
};

export function createVideoBatchWorkflow({ root }: CreateVideoBatchOptions) {
  const g = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;

  const outFormat = g<HTMLSelectElement>("vbatch-out-format");
  const outCodec = g<HTMLSelectElement>("vbatch-out-codec");
  const quality = g<HTMLInputElement>("vbatch-quality");
  const qualityVal = g<HTMLElement>("vbatch-quality-val");
  const qualityRate = g<HTMLElement>("vbatch-quality-rate");
  const mute = g<HTMLInputElement>("vbatch-mute");
  const enableResize = g<HTMLInputElement>("vbatch-enable-resize");
  const resizeControls = g<HTMLDivElement>("vbatch-resize-controls");
  const maxdimPreset = g<HTMLSelectElement>("vbatch-maxdim-preset");
  const maxdim = g<HTMLInputElement>("vbatch-maxdim");
  bindBatchPrivacy(g<HTMLInputElement>("vbatch-privacy-strip"), g<HTMLElement>("vbatch-privacy-found"));

  // AI steps, applied to every video
  const enableUpscale = g<HTMLInputElement>("vbatch-enable-upscale");
  const upscaleModel = g<HTMLSelectElement>("vbatch-upscale-model");
  const bgRemove = bindBgRemoveControls(root, "vbatch", {
    warning: (fill) => transparencyProblem(fill, outFormat.value, outCodec.value, enableUpscale.checked),
  });
  const enhance = bindEnhanceControls(root, "vbatch");

  function updateQualityUI() {
    const q = parseInt(quality.value);
    qualityVal.textContent = QUALITY_LABELS[q] || "Medium";
    qualityRate.textContent = QUALITY_RATE[q] || "";
  }

  function activeMaxDim(): number | null {
    if (!enableResize.checked) return null;
    const m = parseInt(maxdim.value);
    return !Number.isNaN(m) && m > 0 ? m : null;
  }

  /** Downscale-only target dims (even for 4:2:0), or null if no resize needed. */
  function targetDims(sw: number, sh: number): { w: number; h: number } | null {
    const maxDim = activeMaxDim();
    if (!maxDim || !sw || !sh) return null;
    const longest = Math.max(sw, sh);
    if (longest <= maxDim) return null;
    const f = maxDim / longest;
    const w = Math.max(2, Math.round(sw * f) & ~1);
    const h = Math.max(2, Math.round(sh * f) & ~1);
    return { w, h };
  }

  // Settings wiring
  outFormat.addEventListener("change", () => {
    populateVideoCodecs(outCodec, outFormat.value);
    bgRemove.sync();
  });
  outCodec.addEventListener("change", () => bgRemove.sync());
  enableUpscale.addEventListener("change", () => bgRemove.sync());
  quality.addEventListener("input", updateQualityUI);
  enableResize.addEventListener("change", () => {
    resizeControls.style.display = enableResize.checked ? "block" : "none";
  });
  maxdimPreset.addEventListener("change", () => {
    if (maxdimPreset.value) maxdim.value = maxdimPreset.value;
  });
  maxdim.addEventListener("input", () => {
    if (maxdim.value !== maxdimPreset.value) maxdimPreset.value = "";
  });
  updateQualityUI();

  const engine = createBatchEngine({
    elements: {
      thumbs: g("vbatch-thumbs"),
      inputCount: g("vbatch-input-count"),
      totalSize: g("vbatch-total-size"),
      queue: g("vbatch-queue"),
      count: g("vbatch-count"),
      processBtn: g<HTMLButtonElement>("vbatch-process-btn"),
      downloadAll: g<HTMLButtonElement>("vbatch-download-all"),
    },
    zipName: "media-converter-videos.zip",
    processButtonLabel: (n) => `🎬 Process All Videos (${n})`,
    makeThumb: (file) => createVideoThumbnail(file).catch(error => {
      logger.warn(`Video thumbnail unavailable for "${file.name}":`, error);
      return null;
    }),
    process: async (file, onProgress) => {
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      try {
        const track = await input.getPrimaryVideoTrack();
        const sw = track ? await track.getDisplayWidth() : 0;
        const sh = track ? await track.getDisplayHeight() : 0;

        const spec = videoOutputSpec(outFormat.value);
        const output = new Output({ format: spec.format, target: new BufferTarget() });

        const video: ConversionVideoOptions = {
          forceTranscode: true,
          codec: outCodec.value as VideoCodec,
          bitrate: QUALITY_MAP[parseInt(quality.value)] || QUALITY_MAP[3],
        };
        const upscale = enableUpscale.checked && !!track;
        // With AI upscale, the size cap applies to the upscaled frames (in the hook), not in Mediabunny
        const dims = targetDims(upscale ? sw * OUTPUT_SCALE : sw, upscale ? sh * OUTPUT_SCALE : sh);
        if (dims && !upscale) {
          video.width = dims.w;
          video.height = dims.h;
          video.fit = "contain";
        }

        // Background removal first (on the source frames), then the upscale around it
        const bg = track ? bgRemove.getVideoOptions() : null;
        if (bg) {
          const problem = transparencyProblem(bg.fill, outFormat.value, outCodec.value, upscale);
          if (problem) throw new Error(problem);
          if (bg.fill === "transparent") video.alpha = "keep";
          const matter = await createBackgroundMatter(bg.model, (message) => onProgress(0, message));
          video.process = createBackgroundProcess(createFrameCompositor(matter, bg), video.process);
        }
        if (upscale) {
          const upscaler = await createFrameUpscaler(upscaleModel.value as UpscaleModelId, (message) => onProgress(0, message));
          const target: UpscaleResizeTarget | null = dims ? { width: dims.w, height: dims.h, fit: "contain" } : null;
          video.process = createUpscaleProcess(upscaler, video.process, target);
          video.processedWidth = target?.width ?? sw * OUTPUT_SCALE;
          video.processedHeight = target?.height ?? sh * OUTPUT_SCALE;
        }

        const audio: ConversionAudioOptions = mute.checked ? { discard: true } : { forceTranscode: false };
        const enhanceOptions = mute.checked ? null : enhance.getOptions();
        const audioTrack = enhanceOptions ? await input.getPrimaryAudioTrack() : null;
        if (enhanceOptions && audioTrack) {
          const setup = await setupVoiceEnhance({
            track: audioTrack,
            options: enhanceOptions,
            span: null,
            ranges: [],
            onStatus: (message) => onProgress(0, message),
            isCancelled: () => false,
          });
          audio.forceTranscode = true;
          if (setup.sampleRate) audio.sampleRate = setup.sampleRate;
          audio.process = setup.wrap(audio.process);
        }
        const step = [bg && "Removing background…", upscale && "Upscaling…", enhanceOptions && audioTrack && "Enhancing voice…"]
          .filter(Boolean)
          .join(" ");

        const conversion = await Conversion.init({ input, output, video, audio, tags: privacyTags() });
        if (!conversion.isValid) {
          conversion.discardedTracks.forEach((t) => logger.warn(`Track discarded: ${t.reason}`));
          throw new Error("Unsupported codec/format combination for this file.");
        }
        conversion.onProgress = (p) => onProgress(p, step || "Processing…");
        await conversion.execute();

        const buffer = (output.target as BufferTarget).buffer;
        if (!buffer) throw new Error("Conversion produced an empty buffer.");
        const blob = new Blob([buffer], { type: spec.mime });

        const dot = file.name.lastIndexOf(".");
        const base = dot > 0 ? file.name.slice(0, dot) : file.name;
        const longestOut = dims ? Math.max(dims.w, dims.h) : Math.max(sw, sh);
        const ai = (upscale ? "_2x" : "") + (bg ? "_nobg" : "") + (enhanceOptions && audioTrack ? "_voice" : "");
        const suffix = ai + (activeMaxDim() && longestOut ? `_${longestOut}px` : ai ? "" : "_web_export");
        return { blob, outName: `${base}${suffix}.${spec.ext}` };
      } finally {
        input.dispose();
      }
    },
  });

  return {
    start: engine.start, dispose: engine.dispose, setActive: engine.setActive,
    getFiles: engine.getFiles, isProcessing: engine.isProcessing,
  };
}

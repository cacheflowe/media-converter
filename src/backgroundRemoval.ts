// In-browser AI background removal through @huggingface/transformers (ONNX,
// WebGPU when available with CPU/WASM fallback).

import { logger } from "./logger";
import type { RawImage } from "@huggingface/transformers";
import { getOrtBackend, type ModelProgress } from "./onnxRuntime";

export type BgRemovalModelId = "quality" | "fast";
export type BgFillOption = "transparent" | "white" | "black" | "custom";
/** Video backgrounds: blurred original, solid color, an image, or transparent (WebM + VP9). */
export type VideoBgFill = "blur" | "color" | "image" | "transparent";

export const BG_REMOVAL_MODELS: Record<
  BgRemovalModelId,
  { repo: string; label: string; webgpuDtype: "fp32" | "fp16"; wasmDtype: "int8" | "q8" | "fp32" }
> = {
  quality: {
    repo: "onnx-community/ormbg-ONNX",
    label: "ORMBG",
    webgpuDtype: "fp32",
    wasmDtype: "int8", // 44 MB model_int8.onnx — fits cleanly in 32-bit WASM
  },
  fast: {
    repo: "Xenova/modnet",
    label: "MODNet",
    webgpuDtype: "fp32", // 26 MB model.onnx
    wasmDtype: "q8", // 6.6 MB model_quantized.onnx
  },
};

export const getBgRemovalBackend = getOrtBackend;

type BgRemover = (image: RawImage) => Promise<RawImage | RawImage[]>;

interface LoadedRemover {
  device: "webgpu" | "wasm";
  run: BgRemover;
  dispose?: () => Promise<void>;
}

const pipelines = new Map<BgRemovalModelId, Promise<LoadedRemover>>();

async function pickDevice(_modelId?: BgRemovalModelId): Promise<"webgpu" | "wasm"> {
  if (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) return "wasm";
  return getOrtBackend();
}

export const getBgRemovalBackendForModel = pickDevice;

async function createPipeline(
  modelId: BgRemovalModelId,
  device: "webgpu" | "wasm",
  onProgress: ModelProgress,
): Promise<LoadedRemover> {
  const { pipeline } = await import("@huggingface/transformers");
  const spec = BG_REMOVAL_MODELS[modelId];
  const dtype = device === "webgpu" ? spec.webgpuDtype : spec.wasmDtype;
  let downloaded = false;
  const started = performance.now();
  const segmenter = await pipeline("background-removal", spec.repo, {
    device,
    dtype,
    session_options: { executionProviders: [device] },
    progress_callback: (info: any) => {
      if (info.status !== "progress_total" || !info.total || downloaded) return;
      if (info.progress >= 100) {
        downloaded = true;
        onProgress(`Preparing ${spec.label} (${device === "webgpu" ? "GPU" : "CPU"})…`);
      } else {
        onProgress(`Downloading ${spec.label}… ${Math.round(info.progress)}%`, info.progress / 100);
      }
    },
  });
  logger.log(`🪄 ${spec.label} ready on ${device} in ${((performance.now() - started) / 1000).toFixed(1)}s.`);
  return {
    device,
    run: segmenter as unknown as BgRemover,
    dispose: typeof segmenter.dispose === "function" ? async () => { await segmenter.dispose(); } : undefined,
  };
}

async function loadRemover(
  modelId: BgRemovalModelId,
  onProgress: ModelProgress,
  forceDevice?: "webgpu" | "wasm",
): Promise<LoadedRemover> {
  let promise = forceDevice ? undefined : pipelines.get(modelId);
  if (!promise) {
    promise = (async () => {
      const device = forceDevice ?? (await pickDevice(modelId));
      try {
        return await createPipeline(modelId, device, onProgress);
      } catch (err) {
        if (forceDevice || device !== "webgpu") throw err;
        logger.warn("🪄 Background removal failed on WebGPU, retrying on CPU:", err);
        return createPipeline(modelId, "wasm", onProgress);
      }
    })();
    promise.catch(() => pipelines.delete(modelId));
    pipelines.set(modelId, promise);
  }
  return promise;
}

/** A loaded background-removal model, kept for running many images or video frames back to back. */
export interface BackgroundMatter {
  label: string;
  /** The cutout of `source` (RGBA, background transparent) at the source size. */
  cutout(source: HTMLCanvasElement): Promise<{ data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }>;
}

/** Loads the model (downloading on first use); falls back to the CPU if the GPU can't run it. */
export async function createBackgroundMatter(
  modelId: BgRemovalModelId,
  onProgress: ModelProgress = () => {},
): Promise<BackgroundMatter> {
  let loaded = await loadRemover(modelId, onProgress);
  const { RawImage: RawImageRuntime } = await import("@huggingface/transformers");
  const label = BG_REMOVAL_MODELS[modelId].label;
  return {
    label,
    async cutout(source) {
      const input = RawImageRuntime.fromCanvas(source);
      let result: RawImage | RawImage[];
      try {
        result = await loaded.run(input);
      } catch (err) {
        if (loaded.device !== "webgpu") throw err;
        logger.warn(`🪄 ${label} inference failed on WebGPU, retrying on CPU:`, err);
        void loaded.dispose?.().catch(() => {});
        onProgress(`GPU backend unsupported for ${label}, retrying on CPU…`);
        loaded = await loadRemover(modelId, onProgress, "wasm");
        result = await loaded.run(input);
      }
      const image = Array.isArray(result) ? result[0] : result;
      if (!image) throw new Error("Background removal produced no output.");
      const rgba = image.rgba();
      return { data: new Uint8ClampedArray(rgba.data), width: rgba.width, height: rgba.height };
    },
  };
}

/** Removes the background from `source` and returns a new RGBA canvas with transparency. */
export async function removeBackgroundCanvas(
  source: HTMLCanvasElement,
  modelId: BgRemovalModelId,
  onProgress: ModelProgress = () => {},
): Promise<HTMLCanvasElement> {
  const matter = await createBackgroundMatter(modelId, onProgress);
  onProgress(`Removing background (${matter.label})…`);
  const { data, width, height } = await matter.cutout(source);
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  out.getContext("2d")!.putImageData(new ImageData(data, width, height), 0, 0);
  return out;
}

/** Composites a transparent cutout onto a solid color, or returns `cutout` unchanged for `"transparent"`. */
export function applyBackgroundFill(
  cutout: HTMLCanvasElement,
  fill: BgFillOption,
  customColor = "#ffffff",
): HTMLCanvasElement {
  if (fill === "transparent") return cutout;
  const out = document.createElement("canvas");
  out.width = cutout.width;
  out.height = cutout.height;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = fill === "white" ? "#ffffff" : fill === "black" ? "#000000" : customColor;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(cutout, 0, 0);
  return out;
}

// Wires one "Remove Background (AI)" card (bgRemoveCard in templates/sharedCards.ts)
// and reads its settings. Shared by the image, image batch, video and video
// batch workspaces; each passes its own output-format check as `warning`.

import { logger } from "./logger";
import {
  getBgRemovalBackendForModel,
  type BgFillOption,
  type BgRemovalModelId,
  type VideoBgFill,
} from "./backgroundRemoval";
import type { VideoBgOptions } from "./videoBackground";

export interface BgRemoveControlOptions {
  /** A warning for the current fill (e.g. transparency the output format can't keep), or null. */
  warning?: (fill: string) => string | null;
  /** Called when the switch is turned on, before the UI syncs (e.g. to pick a format that keeps alpha). */
  onEnable?: () => void;
}

export function bindBgRemoveControls(root: Document | ShadowRoot, prefix: string, opts: BgRemoveControlOptions = {}) {
  const el = <T extends HTMLElement>(name: string) => {
    const found = root.getElementById(`${prefix}-${name}`);
    if (!found) throw new Error(`DOM element not found: #${prefix}-${name}`);
    return found as T;
  };
  const optional = <T extends HTMLElement>(name: string) => root.getElementById(`${prefix}-${name}`) as T | null;
  const enable = el<HTMLInputElement>("enable-bg-remove");
  const model = el<HTMLSelectElement>("bg-remove-model");
  const fill = el<HTMLSelectElement>("bg-remove-fill");
  const colorWrap = el<HTMLElement>("bg-remove-color-wrap");
  const color = el<HTMLInputElement>("bg-remove-color");
  const warn = el<HTMLElement>("bg-remove-warn");
  const status = el<HTMLElement>("bg-remove-status");
  // Video only
  const imageWrap = optional<HTMLElement>("bg-remove-image-wrap");
  const imageInput = optional<HTMLInputElement>("bg-remove-image");
  const blurWrap = optional<HTMLElement>("bg-remove-blur-wrap");
  const blur = optional<HTMLInputElement>("bg-remove-blur");
  const defaultStatus = status.textContent ?? "";
  let image: ImageBitmap | null = null;

  function sync() {
    const value = fill.value;
    colorWrap.hidden = value !== "custom" && value !== "color";
    if (imageWrap) imageWrap.hidden = value !== "image";
    if (blurWrap) blurWrap.hidden = value !== "blur";
    const message = enable.checked ? opts.warning?.(value) ?? null : null;
    warn.hidden = !message;
    warn.textContent = message ?? "";
  }

  async function refreshStatus() {
    const backend = await getBgRemovalBackendForModel(model.value as BgRemovalModelId);
    status.textContent =
      backend === "webgpu"
        ? defaultStatus
        : "⚠️ WebGPU isn't available here, so this runs on the CPU (WASM) and is much slower. The model downloads once and is cached.";
  }

  enable.addEventListener("change", () => {
    if (enable.checked) {
      opts.onEnable?.();
      void refreshStatus();
    }
    sync();
  });
  model.addEventListener("change", () => {
    if (enable.checked) void refreshStatus();
  });
  fill.addEventListener("change", sync);
  imageInput?.addEventListener("change", async () => {
    image?.close();
    image = null;
    const file = imageInput.files?.[0];
    if (!file) return;
    try {
      image = await createImageBitmap(file);
    } catch (error) {
      logger.warn("Background image could not be read:", error);
      warn.hidden = false;
      warn.textContent = "That background image couldn't be read. Try a JPEG, PNG or WebP.";
    }
  });
  sync();

  return {
    enable,
    model,
    fill,
    color,
    sync,
    refreshStatus,
    isEnabled: () => enable.checked,
    getModel: () => model.value as BgRemovalModelId,
    setStatus: (text: string) => (status.textContent = text),
    /** Image settings: the fill and its custom color. */
    getImageFill: () => ({ fill: fill.value as BgFillOption, color: color.value }),
    /** Video settings, or null when off (unless `evenIfOff`, e.g. for a preview). */
    getVideoOptions(evenIfOff = false): VideoBgOptions | null {
      if (!enable.checked && !evenIfOff) return null;
      return {
        model: model.value as BgRemovalModelId,
        fill: fill.value as VideoBgFill,
        color: color.value,
        image,
        blur: Number(blur?.value ?? 5),
      };
    },
  };
}

export type BgRemoveControls = ReturnType<typeof bindBgRemoveControls>;

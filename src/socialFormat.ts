// Social formats: fixed output sizes for common feeds/stories, filled by
// cropping (the crop box is locked to the target aspect) or fitted inside the
// frame over a blurred copy of the picture or a solid color.
//
// Shared by the video workspace (as a Mediabunny `process` hook) and the image
// workspace (drawn once onto the export canvas).

import { VideoSample, type ConversionVideoOptions } from "mediabunny";

export interface SocialPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const SOCIAL_PRESETS: SocialPreset[] = [
  { id: "square", label: "Square 1:1 — 1080×1080 (feed posts)", width: 1080, height: 1080 },
  { id: "portrait", label: "Portrait 4:5 — 1080×1350 (feed posts)", width: 1080, height: 1350 },
  { id: "vertical", label: "Vertical 9:16 — 1080×1920 (Stories, Reels, Shorts, TikTok)", width: 1080, height: 1920 },
  { id: "landscape", label: "Landscape 16:9 — 1920×1080 (YouTube, X)", width: 1920, height: 1080 },
  { id: "link", label: "Link card 1.91:1 — 1200×628 (link previews)", width: 1200, height: 628 },
];

export function socialPreset(id: string): SocialPreset | undefined {
  return SOCIAL_PRESETS.find((p) => p.id === id);
}

export type SocialMode = "fill" | "fit";
/** "blur" draws a blurred, darkened copy of the frame behind it; otherwise a CSS color. */
export type SocialBackground = "blur" | string;

export interface SocialTarget {
  width: number;
  height: number;
  background: SocialBackground;
  /** How the frame is sized to the target: "contain" (default), "cover" or "fill" (stretched). */
  fit?: "contain" | "cover" | "fill";
}

/** Largest rect of the target aspect inside `width`×`height`, centered, even-sized. */
export function aspectCropRect(width: number, height: number, aspect: number) {
  let w = width;
  let h = Math.round(w / aspect);
  if (h > height) {
    h = height;
    w = Math.round(h * aspect);
  }
  w = Math.max(2, Math.floor(w / 2) * 2);
  h = Math.max(2, Math.floor(h / 2) * 2);
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h };
}

/**
 * Fits `rect` to `aspect` around its center, staying inside `bounds`
 * (used to keep a dragged crop box locked to the social aspect).
 */
export function lockRectAspect(
  rect: { x: number; y: number; width: number; height: number },
  aspect: number,
  bounds: { width: number; height: number },
  round: (value: number) => number = Math.round,
) {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  // Keep the larger side of the proposal, derive the other from the aspect
  let w = rect.width;
  let h = w / aspect;
  if (h < rect.height) {
    h = rect.height;
    w = h * aspect;
  }
  const scale = Math.min(1, bounds.width / w, bounds.height / h);
  w *= scale;
  h *= scale;
  const x = Math.min(Math.max(0, cx - w / 2), bounds.width - w);
  const y = Math.min(Math.max(0, cy - h / 2), bounds.height - h);
  return { x: round(x), y: round(y), width: round(w), height: round(h) };
}

/** Working canvases reused across frames. */
export interface LetterboxCanvases {
  out: HTMLCanvasElement;
  small: HTMLCanvasElement;
}

export function createLetterboxCanvases(): LetterboxCanvases {
  return { out: document.createElement("canvas"), small: document.createElement("canvas") };
}

/**
 * Draws `source` (sw×sh) contained in `target` (or sized by `target.fit`), over a blurred cover-scaled copy
 * or a solid color. The blur is a downscale/upscale (works everywhere, unlike
 * `ctx.filter`, and is cheap enough per video frame).
 */
export function drawLetterboxed(
  canvases: LetterboxCanvases,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  target: SocialTarget,
): HTMLCanvasElement {
  const { out, small } = canvases;
  if (out.width !== target.width || out.height !== target.height) {
    out.width = target.width;
    out.height = target.height;
  }
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (target.background === "blur") {
    // Cover-scale into a tiny canvas, then stretch it back up: a soft blur
    const sw2 = Math.max(4, Math.round(target.width / 24));
    const sh2 = Math.max(4, Math.round(target.height / 24));
    if (small.width !== sw2 || small.height !== sh2) {
      small.width = sw2;
      small.height = sh2;
    }
    const sctx = small.getContext("2d")!;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    const cover = Math.max(sw2 / sw, sh2 / sh);
    sctx.drawImage(source, (sw2 - sw * cover) / 2, (sh2 - sh * cover) / 2, sw * cover, sh * cover);
    ctx.drawImage(small, 0, 0, target.width, target.height);
    ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
    ctx.fillRect(0, 0, target.width, target.height);
  } else {
    ctx.clearRect(0, 0, target.width, target.height); // for a transparent background
    ctx.fillStyle = target.background;
    ctx.fillRect(0, 0, target.width, target.height);
  }

  const [kx, ky] = [target.width / sw, target.height / sh];
  const scale = target.fit === "cover" ? Math.max(kx, ky) : Math.min(kx, ky);
  const dw = target.fit === "fill" ? target.width : sw * scale;
  const dh = target.fit === "fill" ? target.height : sh * scale;
  ctx.drawImage(source, (target.width - dw) / 2, (target.height - dh) / 2, dw, dh);
  return out;
}

type VideoProcess = NonNullable<ConversionVideoOptions["process"]>;
type ProcessItem = Exclude<Awaited<ReturnType<VideoProcess>>, null | unknown[]>;

/**
 * Letterboxes every frame the `inner` chain produces into the social target.
 * Runs last, so it sees the frames that would otherwise be encoded.
 */
export function createLetterboxProcess(target: SocialTarget, inner: VideoProcess | undefined): VideoProcess {
  const canvases = createLetterboxCanvases();

  function boxOne(item: ProcessItem, sample: VideoSample) {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    let timestamp = sample.timestamp;
    let duration = sample.duration;
    if (item instanceof VideoSample) {
      source = item.toCanvasImageSource();
      width = item.displayWidth;
      height = item.displayHeight;
      timestamp = item.timestamp;
      duration = item.duration;
    } else {
      source = item as CanvasImageSource;
      width = (item as HTMLCanvasElement).width;
      height = (item as HTMLCanvasElement).height;
    }
    const frame = drawLetterboxed(canvases, source, width, height, target);
    // Samples the inner hook created are ours to release; the input sample is Mediabunny's
    if (item instanceof VideoSample && item !== sample) item.close();
    // VideoSample copies the canvas, so it is safe to reuse for the next frame
    return new VideoSample(frame, { timestamp, duration });
  }

  return async (sample) => {
    const result = inner ? await inner(sample) : sample;
    if (!result) return null;
    if (!Array.isArray(result)) return boxOne(result as ProcessItem, sample);
    return result.map((item) => boxOne(item as ProcessItem, sample));
  };
}

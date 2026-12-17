// AI background removal for video: each frame is matted with the same models
// as the image workspace (MODNet / ORMBG via backgroundRemoval.ts), then the
// person is placed over a blurred copy of the frame, a solid color, an image,
// or transparency (WebM + VP9 only).
//
// The model runs on a small copy of the frame (it resizes to its own input size
// anyway); the matte is scaled back up with smoothing and blended a little with
// the previous frame's, which calms edge flicker between frames.

import { VideoSample, type ConversionVideoOptions } from "mediabunny";
import type { BackgroundMatter, BgRemovalModelId, VideoBgFill } from "./backgroundRemoval";

type VideoProcess = NonNullable<ConversionVideoOptions["process"]>;

export interface VideoBgOptions {
  model: BgRemovalModelId;
  fill: VideoBgFill;
  /** Solid fill color (also used for "image" while no image is chosen). */
  color: string;
  image: ImageBitmap | null;
  /** Background blur, 1 (light) to 10 (heavy). */
  blur: number;
}

/** Longest side of the frame copy the model sees. */
const MATTE_MAX_SIDE = 512;
/** Share of the previous frame's matte kept in each new one (consecutive frames only). */
const MATTE_SMOOTHING = 0.35;
/** Frames further apart than this (a seek, a section gap) aren't smoothed together. */
const SMOOTH_MAX_GAP = 0.25;

const canvas2d = () => {
  const canvas = document.createElement("canvas");
  return { canvas, ctx: canvas.getContext("2d")! };
};
const fitCanvas = (canvas: HTMLCanvasElement, width: number, height: number) => {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
};

/** Draws `image` to cover width × height, centered (like CSS object-fit: cover). */
function drawCover(ctx: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, width: number, height: number) {
  const scale = Math.max(width / image.width, height / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

export interface FrameCompositor {
  label: string;
  /**
   * Returns the frame with its background replaced. The canvas is reused by the
   * next call, so draw it or wrap it in a VideoSample first. Pass the frame's
   * time to smooth the matte with the previous frame.
   */
  composite(source: CanvasImageSource, width: number, height: number, time?: number): Promise<HTMLCanvasElement>;
}

export function createFrameCompositor(matter: BackgroundMatter, options: VideoBgOptions): FrameCompositor {
  const small = canvas2d();
  const mask = canvas2d();
  const fg = canvas2d();
  const out = canvas2d();
  const blurred = canvas2d();
  let previous: Uint8ClampedArray | null = null;
  let previousTime: number | null = null;

  function paintBackground(source: CanvasImageSource, width: number, height: number) {
    const ctx = out.ctx;
    ctx.clearRect(0, 0, width, height);
    if (options.fill === "transparent") return;
    if (options.fill === "blur") {
      // Scale down and back up: a cheap, smooth blur that works without ctx.filter (Safari)
      const factor = 2 + options.blur * 2;
      fitCanvas(blurred.canvas, Math.max(1, Math.round(width / factor)), Math.max(1, Math.round(height / factor)));
      blurred.ctx.imageSmoothingQuality = "high";
      blurred.ctx.drawImage(source, 0, 0, blurred.canvas.width, blurred.canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(blurred.canvas, 0, 0, width, height);
      return;
    }
    if (options.fill === "image" && options.image) {
      drawCover(ctx, options.image, width, height);
      return;
    }
    ctx.fillStyle = options.color;
    ctx.fillRect(0, 0, width, height);
  }

  async function composite(source: CanvasImageSource, width: number, height: number, time?: number) {
    // 1. Matte a small copy
    const scale = Math.min(1, MATTE_MAX_SIDE / Math.max(width, height));
    fitCanvas(small.canvas, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    small.ctx.drawImage(source, 0, 0, small.canvas.width, small.canvas.height);
    const cut = await matter.cutout(small.canvas);

    // 2. Keep only its alpha, blended with the last frame's when they're consecutive
    const alpha = new Uint8ClampedArray(cut.width * cut.height * 4);
    const smooth =
      previous?.length === alpha.length && time !== undefined && previousTime !== null && Math.abs(time - previousTime) <= SMOOTH_MAX_GAP;
    for (let i = 3; i < alpha.length; i += 4) {
      alpha[i] = smooth ? cut.data[i] * (1 - MATTE_SMOOTHING) + previous![i] * MATTE_SMOOTHING : cut.data[i];
    }
    previous = alpha;
    previousTime = time ?? null;
    fitCanvas(mask.canvas, cut.width, cut.height);
    mask.ctx.putImageData(new ImageData(alpha, cut.width, cut.height), 0, 0);

    // 3. Cut the full-size frame out with the scaled-up matte
    fitCanvas(fg.canvas, width, height);
    fg.ctx.globalCompositeOperation = "source-over";
    fg.ctx.clearRect(0, 0, width, height);
    fg.ctx.drawImage(source, 0, 0, width, height);
    fg.ctx.globalCompositeOperation = "destination-in";
    fg.ctx.imageSmoothingQuality = "high";
    fg.ctx.drawImage(mask.canvas, 0, 0, width, height);
    fg.ctx.globalCompositeOperation = "source-over";

    // 4. New background, then the person on top
    fitCanvas(out.canvas, width, height);
    paintBackground(source, width, height);
    out.ctx.drawImage(fg.canvas, 0, 0);
    return out.canvas;
  }

  return { label: matter.label, composite };
}

/**
 * Replaces the background of each frame, then hands it to `inner`. Place it
 * right after the crop and before captions (so captions stay on top). Frames
 * `isKept` rejects (gaps between trim sections) pass through untouched, since
 * a later step drops them anyway.
 */
export function createBackgroundProcess(
  compositor: FrameCompositor,
  inner: VideoProcess | undefined,
  isKept?: (timestamp: number) => boolean,
): VideoProcess {
  const stage = canvas2d();
  return async (sample: VideoSample) => {
    if (isKept && !isKept(sample.timestamp)) return inner ? inner(sample) : sample;
    const width = sample.displayWidth;
    const height = sample.displayHeight;
    fitCanvas(stage.canvas, width, height);
    // sample.draw() applies rotation metadata, so coordinates are in display space
    sample.draw(stage.ctx, 0, 0);
    const frame = await compositor.composite(stage.canvas, width, height, sample.timestamp);
    // VideoSample copies the canvas on construction, so reusing it is safe
    const replaced = new VideoSample(frame, { timestamp: sample.timestamp, duration: sample.duration });
    if (!inner) return replaced;
    const result = await inner(replaced);
    // Close our frame unless the inner step passed it on
    const passedOn = result === replaced || (Array.isArray(result) && result.includes(replaced));
    if (!passedOn) replaced.close();
    return result;
  };
}

/** Whether an output container/codec can keep transparency. */
export const supportsAlpha = (container: string, codec: string) => container === "webm" && codec === "vp9";

/** Why a transparent background can't be kept with these settings, or null. */
export function transparencyProblem(fill: string, container: string, codec: string, upscale: boolean): string | null {
  if (fill !== "transparent") return null;
  if (!supportsAlpha(container, codec)) {
    return "Transparency needs WebM with the VP9 codec. Set the output format to WebM and the codec to VP9, or pick another background.";
  }
  if (upscale) return "AI upscale doesn't keep transparency. Turn the upscale off, or pick another background.";
  return null;
}

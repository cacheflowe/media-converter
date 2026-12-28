// Frame crop as a Mediabunny video `process` hook, used on phones and for a crop
// that moves (following a person).
//
// Mediabunny's built-in `crop` option gives wrong output on iPhone (the whole
// frame is squeezed into the crop size), while the same file crops correctly on
// desktop. Drawing the crop rectangle ourselves with a canvas avoids that path.
// The hook runs before any other process step, so later steps (speed, sections,
// upscale) see already-cropped frames.

import { VideoSample, type ConversionVideoOptions } from "mediabunny";

export interface CropFrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type VideoProcess = NonNullable<ConversionVideoOptions["process"]>;

/**
 * Crops every frame to `crop`. With `positionAt`, the crop's top-left corner moves:
 * it is asked for each frame's position, in (fractional) source pixels.
 */
export function createCropProcess(
  crop: CropFrameRect,
  inner: VideoProcess | undefined,
  positionAt?: (timestamp: number) => { x: number; y: number },
): VideoProcess {
  const canvas = document.createElement("canvas");
  canvas.width = crop.width;
  canvas.height = crop.height;
  const ctx = canvas.getContext("2d")!;
  // A fixed crop is a 1:1 copy, so no resampling. A moving one lands between pixels,
  // and resampling keeps slow moves from stepping a pixel at a time.
  ctx.imageSmoothingEnabled = !!positionAt;

  // Full-frame staging canvas. iOS ignores the source rectangle when drawing a
  // decoded video frame directly (the whole frame lands in the destination), but
  // honors it when the source is a canvas. So draw the full frame first, then crop.
  const full = document.createElement("canvas");
  const fullCtx = full.getContext("2d")!;

  return async (sample: VideoSample) => {
    if (full.width !== sample.displayWidth || full.height !== sample.displayHeight) {
      full.width = sample.displayWidth;
      full.height = sample.displayHeight;
    }
    // sample.draw() applies rotation metadata, so coordinates are in display space
    sample.draw(fullCtx, 0, 0);
    const { x, y } = positionAt?.(sample.timestamp) ?? crop;
    ctx.clearRect(0, 0, crop.width, crop.height);
    ctx.drawImage(full, x, y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    // VideoSample copies the canvas on construction, so reusing it is safe
    const cropped = new VideoSample(canvas, { timestamp: sample.timestamp, duration: sample.duration });
    if (!inner) return cropped;
    const result = await inner(cropped);
    // Close our frame unless the inner step passed it on
    const passedOn = result === cropped || (Array.isArray(result) && result.includes(cropped));
    if (!passedOn) cropped.close();
    return result;
  };
}

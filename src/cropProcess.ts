// Frame crop as a Mediabunny video `process` hook, used on phones.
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

export function createCropProcess(crop: CropFrameRect, inner: VideoProcess | undefined): VideoProcess {
  const canvas = document.createElement("canvas");
  canvas.width = crop.width;
  canvas.height = crop.height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false; // crop is a 1:1 copy, so no resampling

  return (sample: VideoSample) => {
    // Source rectangle in display pixels, drawn 1:1 into the output canvas
    ctx.clearRect(0, 0, crop.width, crop.height);
    ctx.drawImage(
      sample.toCanvasImageSource() as CanvasImageSource,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      crop.width,
      crop.height,
    );
    // VideoSample copies the canvas on construction, so reusing it is safe
    const cropped = new VideoSample(canvas, { timestamp: sample.timestamp, duration: sample.duration });
    return inner ? inner(cropped) : cropped;
  };
}

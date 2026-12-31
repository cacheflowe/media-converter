// Cropping on the timeline, as plain functions: the part of the picture each clip
// shows, and where that lands in the output frame. Playback and export place
// frames with the same function, so they match.
import { lockRectAspect } from "./socialFormat";

export type Size = { width: number; height: number };

/** A part of the picture, in fractions (0 to 1) of its width and height. */
export type CropArea = { x: number; y: number; width: number; height: number };

/** A clip's crop. Unless it's `free`, it is fitted to the output's shape wherever it's used. */
export type PieceCrop = CropArea & { free?: boolean };

export const WHOLE: CropArea = { x: 0, y: 0, width: 1, height: 1 };

export const toPixels = (area: CropArea, size: Size): CropArea =>
  ({ x: area.x * size.width, y: area.y * size.height, width: area.width * size.width, height: area.height * size.height });
export const toFractions = (area: CropArea, size: Size): CropArea =>
  ({ x: area.x / size.width, y: area.y / size.height, width: area.width / size.width, height: area.height / size.height });

/** The part of a `size` picture that is shown in a frame of `aspect`. Undefined: all of it. */
export function shownArea(crop: PieceCrop | undefined, size: Size, aspect: number): CropArea | undefined {
  if (!crop) return undefined;
  const { x, y, width, height, free } = crop;
  const area = { x, y, width, height };
  return free ? area : toFractions(lockRectAspect(toPixels(area, size), aspect, size, (value) => value), size);
}

/** The size of a crop in even pixels, for an output that follows it. */
export const croppedSize = (crop: CropArea, size: Size): Size => {
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  return { width: even(crop.width * size.width), height: even(crop.height * size.height) };
};

/**
 * Keeps a resized box at `aspect` with its opposite corner in place, like the free
 * box. All in pixels of the picture. `proposed` comes from the crop editor, `before` is the box so far.
 */
export function resizeLocked(proposed: CropArea, before: CropArea, aspect: number, size: Size): CropArea {
  const right = before.x + before.width;
  const bottom = before.y + before.height;
  const fromRight = proposed.x !== before.x;
  const fromBottom = proposed.y !== before.y;
  const wider = proposed.width !== before.width;
  const taller = proposed.height !== before.height;
  // A corner follows both directions; a single edge (arrow keys) decides alone
  const wanted = wider && taller ? (proposed.width + proposed.height * aspect) / 2
    : taller ? proposed.height * aspect : proposed.width;
  const room = Math.min(fromRight ? right : size.width - before.x, (fromBottom ? bottom : size.height - before.y) * aspect);
  const width = Math.min(room, Math.max(wanted, 16 * Math.max(1, aspect)));
  const height = width / aspect;
  return { x: fromRight ? right - width : before.x, y: fromBottom ? bottom - height : before.y, width, height };
}

/**
 * Where the whole picture goes in a `frame` so that `area` fills it, or fits inside
 * black bars. `clip` is the part of the frame that is painted.
 */
export function placePicture(size: Size, area: CropArea | undefined, frame: Size): CropArea & { clip: CropArea } {
  const part = toPixels(area ?? WHOLE, size);
  const [kx, ky] = [frame.width / part.width, frame.height / part.height];
  let scale = Math.min(kx, ky);
  // A crop made for this frame can be off by a rounded pixel: no hairline of black for that
  const fill = Math.max(kx, ky);
  if (area && Math.abs(part.width * fill - frame.width) < 2 && Math.abs(part.height * fill - frame.height) < 2) scale = fill;
  const width = Math.min(frame.width, part.width * scale);
  const height = Math.min(frame.height, part.height * scale);
  return {
    x: (frame.width - part.width * scale) / 2 - part.x * scale,
    y: (frame.height - part.height * scale) / 2 - part.y * scale,
    width: size.width * scale,
    height: size.height * scale,
    clip: { x: (frame.width - width) / 2, y: (frame.height - height) / 2, width, height },
  };
}

/**
 * Paints a frame: black, then the picture where `placePicture()` puts it. `draw` paints
 * the whole picture and the rest is clipped off: iOS ignores the source rectangle when
 * a decoded video frame is drawn, so cropping must not rely on it.
 */
export function drawPlaced(
  ctx: CanvasRenderingContext2D, frame: Size, placed: ReturnType<typeof placePicture>,
  draw: (x: number, y: number, width: number, height: number) => void,
) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, frame.width, frame.height);
  const { clip } = placed;
  ctx.save();
  ctx.beginPath();
  ctx.rect(clip.x, clip.y, clip.width, clip.height);
  ctx.clip();
  draw(placed.x, placed.y, placed.width, placed.height);
  ctx.restore();
}

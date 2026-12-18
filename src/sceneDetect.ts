// Scene (shot) detection: decodes the video at thumbnail size and marks a cut
// where consecutive frames differ sharply in both color histogram and pixels.
//
// The histogram ignores motion within a shot; the pixel difference ignores a
// shot whose colors stay similar but whose content jumps. A cut also has to
// stand out from the recent average, so fast pans don't read as cuts.
import { CanvasSink, type InputVideoTrack } from "mediabunny";

export type Scene = {
  start: number;
  end: number;
  /** First frame of the scene, ~160 px wide. */
  thumb: HTMLCanvasElement;
};

export type SceneSensitivity = "low" | "medium" | "high" | "very-high";

/** Where the named presets sit on the 0–100 sensitivity scale. */
export const SCENE_PRESETS: Record<SceneSensitivity, number> = { low: 25, medium: 45, high: 65, "very-high": 80 };

/**
 * Sensitivity level → [level, histogram threshold, contrast]. The threshold (0–1) is how
 * different two frames must be; lower finds more cuts. The contrast is how far a change
 * must stand out from the recent average; lower lets gradual changes during steady motion
 * register too. Past Very high (80) both keep dropping, down to lighting changes.
 */
const SCENE_SCALE: [number, number, number][] = [
  [0, 0.65, 3],
  [25, 0.5, 3],
  [45, 0.33, 3],
  [65, 0.2, 3],
  [80, 0.12, 2],
  [100, 0.04, 1.25],
];

/** Detector settings for a sensitivity level (0–100, or a preset name). */
export function sceneParams(sensitivity: number | SceneSensitivity) {
  const level = Math.min(100, Math.max(0, typeof sensitivity === "number" ? sensitivity : SCENE_PRESETS[sensitivity]));
  let i = 1;
  while (i < SCENE_SCALE.length - 1 && level > SCENE_SCALE[i][0]) i++;
  const [l0, t0, c0] = SCENE_SCALE[i - 1];
  const [l1, t1, c1] = SCENE_SCALE[i];
  const f = (level - l0) / (l1 - l0);
  // The threshold eases geometrically, so each step up the scale feels about the same
  return { threshold: t0 * Math.pow(t1 / t0, f), contrast: c0 + (c1 - c0) * f };
}

/** Histogram-difference thresholds of the presets. */
export const SCENE_THRESHOLDS = Object.fromEntries(
  Object.keys(SCENE_PRESETS).map((name) => [name, sceneParams(name as SceneSensitivity).threshold]),
) as Record<SceneSensitivity, number>;

/** Contrast of the presets (see SCENE_SCALE). */
export const SCENE_CONTRAST = Object.fromEntries(
  Object.keys(SCENE_PRESETS).map((name) => [name, sceneParams(name as SceneSensitivity).contrast]),
) as Record<SceneSensitivity, number>;

export type DetectScenesOptions = {
  /** 0–100 (higher finds more cuts) or a preset name. */
  sensitivity?: number | SceneSensitivity;
  /** Cuts closer than this to the previous one are ignored (seconds). */
  minLength?: number;
  signal?: AbortSignal;
  /** 0–1 */
  onProgress?: (fraction: number) => void;
};

const THUMB_WIDTH = 160;
const SAMPLE_W = 48;
const SAMPLE_H = 27;
const BINS = 16; // per channel
const HISTORY = 12;

export type FrameSignature = { hist: Float32Array; rgb: Uint8Array };

/** Normalized RGB histogram (3 × BINS) and the RGB pixels of a small frame. */
export function frameSignature(data: Uint8ClampedArray): FrameSignature {
  const pixels = data.length / 4;
  const hist = new Float32Array(BINS * 3);
  const rgb = new Uint8Array(pixels * 3);
  const shift = 8 - Math.log2(BINS);
  for (let i = 0, p = 0; p < pixels; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    hist[r >> shift]++;
    hist[BINS + (g >> shift)]++;
    hist[2 * BINS + (b >> shift)]++;
    rgb[p * 3] = r;
    rgb[p * 3 + 1] = g;
    rgb[p * 3 + 2] = b;
  }
  for (let i = 0; i < hist.length; i++) hist[i] /= pixels;
  return { hist, rgb };
}

/**
 * Histogram distance (0 = identical, 1 = disjoint) and mean absolute RGB difference (0–1).
 * RGB rather than luma, so a cut between shots of equal brightness but different color counts.
 */
export function frameDifference(a: FrameSignature, b: FrameSignature): { hist: number; pixel: number } {
  let h = 0;
  for (let i = 0; i < a.hist.length; i++) h += Math.abs(a.hist[i] - b.hist[i]);
  let p = 0;
  for (let i = 0; i < a.rgb.length; i++) p += Math.abs(a.rgb[i] - b.rgb[i]);
  // Each channel's histogram sums to 1, so the L1 distance is at most 2 per channel
  return { hist: h / 6, pixel: p / a.rgb.length / 255 };
}

/**
 * Decides cuts from a stream of frame differences. Kept separate from decoding so
 * it can be tested with synthetic numbers.
 */
export function createCutDetector(threshold: number, minLength: number, contrast = 3) {
  const recent: number[] = [];
  let lastCut = -Infinity;
  return (timestamp: number, diff: { hist: number; pixel: number }): boolean => {
    const average = recent.length ? recent.reduce((s, x) => s + x, 0) / recent.length : 0;
    const candidate = diff.hist > threshold && diff.pixel > threshold / 3 && diff.hist > average * contrast;
    // Every difference joins the history, cuts included: constant fast motion then
    // raises the bar instead of reading as a cut on every frame
    recent.push(diff.hist);
    if (recent.length > HISTORY) recent.shift();
    if (candidate && timestamp - lastCut >= minLength) {
      lastCut = timestamp;
      return true;
    }
    return false;
  };
}

function copyCanvas(source: HTMLCanvasElement | OffscreenCanvas): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  copy.getContext("2d")!.drawImage(source, 0, 0);
  return copy;
}

/** Splits a video track into scenes. Rejects with an AbortError when `signal` aborts. */
export async function detectScenes(track: InputVideoTrack, options: DetectScenesOptions = {}): Promise<Scene[]> {
  const { sensitivity = "medium", minLength = 1, signal, onProgress } = options;
  const duration = await track.computeDuration();
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const thumbHeight = Math.max(2, Math.round((THUMB_WIDTH * height) / Math.max(1, width)));

  const sink = new CanvasSink(track, { width: THUMB_WIDTH, height: thumbHeight, fit: "fill", poolSize: 2 });
  const sample = document.createElement("canvas");
  sample.width = SAMPLE_W;
  sample.height = SAMPLE_H;
  const sampleCtx = sample.getContext("2d", { willReadFrequently: true })!;
  const { threshold, contrast } = sceneParams(sensitivity);
  const isCut = createCutDetector(threshold, minLength, contrast);

  const scenes: Scene[] = [];
  let previous: FrameSignature | null = null;
  let lastProgress = 0;
  for await (const frame of sink.canvases()) {
    signal?.throwIfAborted();
    sampleCtx.drawImage(frame.canvas, 0, 0, SAMPLE_W, SAMPLE_H);
    const signature = frameSignature(sampleCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data);
    if (!previous) {
      scenes.push({ start: 0, end: duration, thumb: copyCanvas(frame.canvas) });
    } else if (isCut(frame.timestamp, frameDifference(previous, signature))) {
      scenes[scenes.length - 1].end = frame.timestamp;
      scenes.push({ start: frame.timestamp, end: duration, thumb: copyCanvas(frame.canvas) });
    }
    previous = signature;
    const fraction = duration > 0 ? Math.min(1, frame.timestamp / duration) : 0;
    if (fraction - lastProgress >= 0.01) {
      lastProgress = fraction;
      onProgress?.(fraction);
    }
  }
  onProgress?.(1);
  return scenes;
}

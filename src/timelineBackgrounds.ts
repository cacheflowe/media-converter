// Background painters for `createTimeline().setBackground()`: a filmstrip of
// video frames and an audio waveform.
import { ALL_FORMATS, BlobSource, CanvasSink, Input, type InputVideoTrack } from "mediabunny";
import { logger } from "./logger";

import type { TimelinePaint } from "./uiTimeline";
export type { TimelinePaint };

const FILMSTRIP_FRAMES = 24;
const FILMSTRIP_HEIGHT = 72;

/**
 * Decodes ~24 evenly spaced frames (small, once) and returns a painter that tiles
 * them across the track, each tile showing the frame nearest its own time.
 * Resolves to null if the track can't be decoded.
 */
export async function loadFilmstrip(track: InputVideoTrack, signal?: AbortSignal): Promise<TimelinePaint | null> {
  try {
    if (!(await track.canDecode())) return null;
    const duration = await track.computeDuration();
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    if (!duration || !width || !height) return null;
    const frameH = FILMSTRIP_HEIGHT;
    const frameW = Math.max(8, Math.round((frameH * width) / height));
    const sink = new CanvasSink(track, { width: frameW, height: frameH, fit: "cover", poolSize: 0 });
    const times = Array.from({ length: FILMSTRIP_FRAMES }, (_, i) => ((i + 0.5) / FILMSTRIP_FRAMES) * duration);
    const frames: { time: number; image: ImageBitmap }[] = [];
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      if (signal?.aborted) break;
      if (frame) frames.push({ time: frame.timestamp, image: await createImageBitmap(frame.canvas) });
    }
    if (signal?.aborted || !frames.length) {
      frames.forEach((f) => f.image.close());
      return null;
    }
    const aspect = frameW / frameH;
    return (ctx, w, h, view) => {
      const tileW = Math.max(12, h * aspect);
      const count = Math.ceil(w / tileW);
      const span = view.end - view.start || duration;
      for (let i = 0; i < count; i++) {
        const t = view.start + ((i + 0.5) * tileW * span) / w;
        let best = frames[0];
        for (const f of frames) if (Math.abs(f.time - t) < Math.abs(best.time - t)) best = f;
        ctx.drawImage(best.image, i * tileW, 0, tileW, h);
      }
    };
  } catch (error) {
    logger.warn("Timeline filmstrip unavailable:", error);
    return null;
  }
}

/** Filmstrip for a file (e.g. a clip in the join list); opens and disposes its own Input. */
export async function loadFilmstripForFile(file: Blob, signal?: AbortSignal): Promise<TimelinePaint | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    return track ? await loadFilmstrip(track, signal) : null;
  } catch (error) {
    logger.warn("Timeline filmstrip unavailable:", error);
    return null;
  } finally {
    input.dispose();
  }
}

export type Peak = { min: number; max: number };

/**
 * Min/max peaks per bucket of `bucketSize` samples (all channels averaged). The
 * fine default keeps the waveform detailed when the timeline is zoomed in.
 */
export function peaksFromBuffer(buffer: AudioBuffer, bucketSize = 256): Peak[] {
  const length = buffer.length;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const size = Math.max(1, Math.floor(bucketSize));
  const peaks: Peak[] = [];
  for (let start = 0; start < length; start += size) {
    let min = 0;
    let max = 0;
    const end = Math.min(length, start + size);
    for (let i = start; i < end; i++) {
      let v = 0;
      for (const data of channels) v += data[i];
      v /= channels.length;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    peaks.push({ min, max });
  }
  return peaks;
}

/**
 * Painter for a centered waveform in `color` (defaults to the canvas's CSS color).
 * `duration` is the length the peaks cover; it defaults to the timeline's whole
 * length when the view isn't zoomed (pass it to support zooming).
 */
export function waveformPaint(peaks: Peak[], color?: string, duration?: number): TimelinePaint {
  return (ctx, w, h, view) => {
    if (!peaks.length) return;
    const total = duration ?? view.end;
    const from = total ? view.start / total : 0;
    const to = total ? view.end / total : 1;
    ctx.fillStyle = color || getComputedStyle(ctx.canvas).color || "#ff6b81";
    const mid = h / 2;
    const amp = mid - 2;
    for (let x = 0; x < w; x++) {
      // Every bucket under this pixel, so peaks never fall between samples
      const n = peaks.length;
      const first = Math.floor((from + (x / w) * (to - from)) * n);
      const last = Math.max(first + 1, Math.floor((from + ((x + 1) / w) * (to - from)) * n));
      let min = 0;
      let max = 0;
      for (let i = Math.max(0, first); i < Math.min(n, last); i++) {
        if (peaks[i].min < min) min = peaks[i].min;
        if (peaks[i].max > max) max = peaks[i].max;
      }
      const y1 = mid - max * amp;
      const y2 = mid - min * amp;
      ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
  };
}

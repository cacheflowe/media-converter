// Helpers for joining several kept sections of a clip into one timeline.
// The conversion spans the first section's start to the last section's end, and
// these map each timestamp (relative to that start) to its place in the joined
// output, or drop it when it falls in a gap between sections.

import type { AudioSample } from "mediabunny";

export type TimeRange = { start: number; end: number };

export function createSectionMapper(ranges: TimeRange[]) {
  const base = ranges[0].start;
  const offsets: number[] = [];
  let acc = 0;
  for (const r of ranges) {
    offsets.push(acc);
    acc += r.end - r.start;
  }
  /** Joined-output time for a timestamp relative to the trim start, or null in a gap. */
  return (t: number) => {
    const abs = t + base;
    const i = ranges.findIndex((r) => abs >= r.start && abs < r.end);
    return i === -1 ? null : abs - ranges[i].start + offsets[i];
  };
}

/**
 * Cuts each audio chunk at the section boundaries, frame-accurately, and moves
 * the kept pieces to their place in the joined output. Chunks can be long (the
 * resampler that runs before `process` hands over 5-second blocks), so a chunk
 * may straddle a gap and yield more than one piece. Every returned sample is a
 * new one the caller owns.
 */
export function createSectionAudioProcess(ranges: TimeRange[]) {
  const base = ranges[0].start;
  const sections: { start: number; end: number; offset: number }[] = [];
  let acc = 0;
  for (const r of ranges) {
    sections.push({ start: r.start - base, end: r.end - base, offset: acc });
    acc += r.end - r.start;
  }

  return (sample: AudioSample): AudioSample | AudioSample[] | null => {
    const rate = sample.sampleRate;
    const frames = sample.numberOfFrames;
    const t0 = sample.timestamp;
    const pieces: AudioSample[] = [];
    for (const s of sections) {
      const from = Math.max(0, Math.min(frames, Math.round((s.start - t0) * rate)));
      const to = Math.max(0, Math.min(frames, Math.round((s.end - t0) * rate)));
      if (to <= from) continue;
      const piece = from === 0 && to === frames ? sample.clone() : sample.trim(from, to);
      piece.setTimestamp(Math.max(0, s.offset + t0 + from / rate - s.start));
      pieces.push(piece);
    }
    if (!pieces.length) return null;
    return pieces.length === 1 ? pieces[0] : pieces;
  };
}

/** Where source time `t` lands in the joined output of `ranges` (sorted, non-overlapping). */
export function editedTimeAt(ranges: TimeRange[], t: number) {
  return ranges.reduce((sum, r) => sum + Math.max(0, Math.min(r.end, t) - r.start), 0);
}

/** A copy of `seconds` of `buffer` from `start` (padded with silence past its end). */
export function sliceAudioBuffer(buffer: AudioBuffer, start: number, seconds: number): AudioBuffer {
  const rate = buffer.sampleRate;
  const from = Math.max(0, Math.round(start * rate));
  const length = Math.max(1, Math.round(seconds * rate));
  const out = new AudioBuffer({ numberOfChannels: buffer.numberOfChannels, length, sampleRate: rate });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    out.copyToChannel(buffer.getChannelData(c).subarray(from, Math.min(buffer.length, from + length)), c);
  }
  return out;
}

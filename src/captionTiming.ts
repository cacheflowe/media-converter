import { sourceTimeToMixTime, validateAudioMix, type AudioMixSettings, type VideoAudioTimeline } from "./audioMix";
import type { CaptionCue } from "./captions";

export type CaptionTimeline = Pick<VideoAudioTimeline, "ranges" | "speed" | "duration">;
export interface AddedCaptionAudio {
  buffer: AudioBuffer;
  settings: AudioMixSettings;
}

function mapSpan(cues: CaptionCue[], from: number, to: number, offset: number, speed: number): CaptionCue[] {
  return cues.flatMap((cue) => {
    const start = Math.max(from, cue.start);
    const end = Math.min(to, cue.end);
    if (end <= start) return [];
    const map = (time: number) => offset + (time - from) / speed;
    const words = cue.words
      .filter((word) => word.end > start && word.start < end)
      .map((word) => ({ ...word, start: map(Math.max(start, word.start)), end: map(Math.min(end, word.end)) }));
    return words.length ? [{ start: map(start), end: map(end), words }] : [];
  });
}

/** Source-audio times remain editable; only the view/export is placed on the edited video. */
export function captionsForOutput(cues: CaptionCue[], timeline: CaptionTimeline, added: AddedCaptionAudio | null) {
  if (added) {
    const { settings, buffer } = added;
    validateAudioMix(settings, buffer.duration, timeline.duration);
    const end = Math.min(settings.trimEnd, settings.trimStart + timeline.duration - settings.offset);
    return mapSpan(cues, settings.trimStart, end, settings.offset, 1);
  }
  const ranges = timeline.ranges ?? [{ start: 0, end: timeline.duration * timeline.speed }];
  let offset = 0;
  return ranges.flatMap((range) => {
    const mapped = mapSpan(cues, range.start, range.end, offset, timeline.speed);
    offset += (range.end - range.start) / timeline.speed;
    return mapped;
  });
}

export function sourceTimeToCaptionTime(time: number, timeline: CaptionTimeline, added: AddedCaptionAudio | null) {
  if (!added) return time;
  const edited = sourceTimeToMixTime(time, timeline);
  if (edited === null) return null;
  const { trimStart, trimEnd, offset } = added.settings;
  const audio = edited - offset + trimStart;
  return edited < offset || edited >= timeline.duration || audio >= trimEnd ? null : audio;
}

export function captionTimeToSourceTime(time: number, timeline: CaptionTimeline, added: AddedCaptionAudio | null) {
  if (!added) return time;
  const { trimStart, trimEnd, offset } = added.settings;
  const edited = time - trimStart + offset;
  if (time < trimStart || time >= trimEnd || edited < 0 || edited >= timeline.duration) return null;
  let remaining = edited * timeline.speed;
  if (!timeline.ranges) return remaining;
  for (const range of timeline.ranges) {
    const length = range.end - range.start;
    if (remaining < length) return range.start + remaining;
    remaining -= length;
  }
  return null;
}

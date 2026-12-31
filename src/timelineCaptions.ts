// Captions on the timeline, as plain functions. Captions belong to a clip and
// keep that clip's own times, so splitting, trimming, moving and duplicating
// pieces carries them along without touching them; this places them on the
// timeline for the lane, the preview, subtitle files and the export.
import type { CaptionCue } from "./captions";
import { retimeCue, insertCue } from "./captionEdit";
import type { SequenceClip } from "./videoSequence";

export type ClipCaptions = ReadonlyMap<SequenceClip, CaptionCue[]>;
/** Pieces on the timeline, in order. */
export type CaptionPiece = { clip: SequenceClip; start: number; end: number };

/** A caption as it plays on the timeline. */
export type TimelineCue = CaptionCue & {
  clip: SequenceClip;
  /** Its place in the clip's own captions. */
  index: number;
  /** Timeline time minus the clip's time. */
  shift: number;
  /** How far its edges can go here: its neighbors, and the ends of the kept part. */
  min: number;
  max: number;
};

type Run = CaptionPiece & { offset: number };

/** Pieces that simply carry on where the one before stopped count as one: a split alone changes no caption. */
function captionRuns(pieces: CaptionPiece[]): Run[] {
  const runs: Run[] = [];
  let offset = 0;
  for (const { clip, start, end } of pieces) {
    const last = runs[runs.length - 1];
    if (last && last.clip === clip && Math.abs(last.end - start) < 1e-6) last.end = end;
    else runs.push({ clip, start, end, offset });
    offset += end - start;
  }
  return runs;
}

/** The captions in the order they play. A word cut in two stays where most of it is heard. */
export function timelineCaptions(pieces: CaptionPiece[], captions: ClipCaptions): TimelineCue[] {
  return captionRuns(pieces).flatMap(({ clip, start, end, offset }) => {
    const shift = offset - start;
    const cues = captions.get(clip) ?? [];
    return cues.flatMap((cue, index) => {
      const from = Math.max(start, cue.start);
      const to = Math.min(end, cue.end);
      if (to <= from) return [];
      const words = cue.words
        .filter((word) => { const middle = (word.start + word.end) / 2; return middle >= start && middle < end; })
        .map((word) => ({ text: word.text, start: Math.max(from, word.start) + shift, end: Math.min(to, word.end) + shift }));
      if (!words.length) return [];
      return [{
        clip, index, shift, words,
        start: from + shift,
        end: to + shift,
        min: Math.max(start, cues[index - 1]?.end ?? 0) + shift,
        max: Math.min(end, cues[index + 1]?.start ?? Infinity) + shift,
      }];
    });
  });
}

/** Where a moment of a clip plays; the place nearest `near` when it plays more than once. Null when it was cut. */
export function clipTimeToTimeline(pieces: CaptionPiece[], clip: SequenceClip, time: number, near = 0): number | null {
  const places = captionRuns(pieces)
    .filter((run) => run.clip === clip && time >= run.start && time < run.end)
    .map((run) => run.offset + time - run.start);
  return places.length ? places.reduce((best, place) => (Math.abs(place - near) < Math.abs(best - near) ? place : best)) : null;
}

/** Adds a caption at a timeline time, inside the kept part it falls in. Null when there's no room. */
export function addTimelineCaption(pieces: CaptionPiece[], captions: ClipCaptions, time: number, text: string) {
  const run = captionRuns(pieces).find(({ start, end, offset }) => time >= offset && time < offset + end - start);
  if (!run) return null;
  const at = run.start + time - run.offset;
  const added = insertCue(captions.get(run.clip) ?? [], at, text);
  if (!added) return null;
  let { cues } = added;
  if (cues[added.index].end > run.end) {
    cues = retimeCue(cues, added.index, at, run.end);
    if (cues[added.index].end > run.end + 1e-6 || cues[added.index].start < at - 1e-6) return null;
  }
  return { clip: run.clip, cues, index: added.index };
}

export function withClipCaptions(captions: ClipCaptions, clip: SequenceClip, cues: CaptionCue[]): ClipCaptions {
  return new Map(captions).set(clip, cues);
}

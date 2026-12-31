// Edit by transcript: the pure part. Words come from Whisper (source time);
// pauses come from the audio's loudness, since Whisper's word timings often
// stretch a word across the silence after it. Cut words and pauses become the
// parts to keep, so the preview and every export follow them.

import type { CaptionWord } from "./transcribe";

export type TimeSpan = { start: number; end: number };

/** Length of one loudness frame. */
export const LEVEL_FRAME_SECONDS = 0.01;
/** Kept pieces shorter than this between two cuts are dropped (a click, not content). */
const MIN_KEEP_SECONDS = 0.05;
/** A pause this close to the file's start or end runs to it (decoded audio can stop short of the video). */
const EDGE_SECONDS = 0.1;

/** RMS loudness per 10 ms frame of mono PCM. */
export function loudnessEnvelope(pcm: Float32Array, sampleRate: number): Float32Array {
  const size = Math.max(1, Math.round(sampleRate * LEVEL_FRAME_SECONDS));
  const levels = new Float32Array(Math.ceil(pcm.length / size));
  for (let f = 0; f < levels.length; f++) {
    const from = f * size;
    const to = Math.min(pcm.length, from + size);
    let sum = 0;
    for (let i = from; i < to; i++) sum += pcm[i] * pcm[i];
    levels[f] = Math.sqrt(sum / Math.max(1, to - from));
  }
  return levels;
}

const toDb = (level: number) => 20 * Math.log10(Math.max(level, 1e-6));

/**
 * The level (dBFS) under which a frame counts as silent: a third of the way
 * from the noise floor (10th percentile, at least -70) to the speech level
 * (95th), so it adapts to room tone and recording level.
 */
export function silenceThreshold(levels: Float32Array): number {
  if (!levels.length) return -60;
  const db = Array.from(levels, toDb).sort((a, b) => a - b);
  // Digital silence (e.g. a silent intro) would put the floor far under the room tone between words
  const floor = Math.max(db[Math.floor(db.length * 0.1)], -70);
  const speech = db[Math.min(db.length - 1, Math.floor(db.length * 0.95))];
  return Math.min(floor + (speech - floor) / 3, speech - 15, -20);
}

/** Silent stretches at least `minSeconds` long. */
export function findPauses(levels: Float32Array, minSeconds: number, thresholdDb = silenceThreshold(levels)): TimeSpan[] {
  const quiet = 10 ** (thresholdDb / 20);
  const pauses: TimeSpan[] = [];
  let from = -1;
  for (let f = 0; f <= levels.length; f++) {
    const silent = f < levels.length && levels[f] < quiet;
    if (silent && from < 0) from = f;
    else if (!silent && from >= 0) {
      const start = from * LEVEL_FRAME_SECONDS;
      const end = f * LEVEL_FRAME_SECONDS;
      if (end - start >= minSeconds - 1e-9) pauses.push({ start, end });
      from = -1;
    }
  }
  return pauses;
}

/** Shorter silences happen inside words and phrases. */
const WORD_PAUSE_SECONDS = 0.25;
/** Room left around the sound: soft consonants fall under the silence threshold. */
const WORD_EDGE_SECONDS = 0.08;
/** A word placed wholly in a pause belongs to the speech this close to it. */
const WORD_SNAP_SECONDS = 0.5;

/**
 * The pauses to trust for word timing. One holding several whole words isn't
 * silence but quieter speech (e.g. a softer clip joined to a loud one), so it is
 * measured again against its own levels.
 */
function pausesBetweenWords(words: CaptionWord[], levels: Float32Array): TimeSpan[] {
  const inside = (pause: TimeSpan) => words.filter((w) => w.start >= pause.start && w.end <= pause.end).length;
  return findPauses(levels, WORD_PAUSE_SECONDS).flatMap((pause) => {
    if (inside(pause) < 2) return [pause];
    const first = Math.round(pause.start / LEVEL_FRAME_SECONDS);
    const own = levels.subarray(first, Math.round(pause.end / LEVEL_FRAME_SECONDS));
    return findPauses(own, WORD_PAUSE_SECONDS)
      .map((p) => ({ start: p.start + pause.start, end: p.end + pause.start }))
      .filter((p) => inside(p) < 2);
  });
}

/**
 * Whisper often stretches a word over the silence before or after it, which
 * makes captions appear early or linger. Trims each word to the side of a pause
 * where its sound is. Words keep their order; steady background sound (no
 * pauses) leaves them unchanged.
 */
export function fitWordsToSpeech(words: CaptionWord[], levels: Float32Array): CaptionWord[] {
  const pauses = pausesBetweenWords(words, levels);
  const fitted: CaptionWord[] = [];
  for (const word of words) {
    let { start, end } = word;
    for (const pause of pauses) {
      if (pause.end <= start || pause.start >= end) continue;
      const before = pause.start - start;
      const after = end - pause.end;
      if (before <= 0 && after <= 0) {
        if (pause.end - start <= WORD_SNAP_SECONDS) {
          end = pause.end + (end - start);
          start = pause.end - WORD_EDGE_SECONDS;
        } else if (start - pause.start <= WORD_SNAP_SECONDS) {
          start = pause.start - WORD_EDGE_SECONDS;
          end = pause.start + WORD_EDGE_SECONDS;
        }
        break;
      }
      if (before >= after) {
        end = Math.min(end, pause.start + WORD_EDGE_SECONDS);
        break;
      }
      start = Math.max(start, pause.end - WORD_EDGE_SECONDS);
    }
    const previous = fitted[fitted.length - 1];
    if (previous) {
      start = Math.max(start, previous.start + 0.05);
      previous.end = Math.min(previous.end, start);
    }
    fitted.push({ ...word, start: Math.max(0, start), end: Math.max(end, start + 0.05) });
  }
  return fitted;
}

// Hesitations only: words like "like" or "so" are often meant, so they stay.
const FILLERS = new Set(["um", "umm", "ummm", "uh", "uhh", "uhhh", "uhm", "erm", "er", "err", "ah", "ahh", "eh", "hmm", "hm", "mm", "mmm"]);

/** Whether a transcript word is a filler sound (um, uh, erm, …), ignoring case and punctuation. */
export const isFiller = (text: string) => FILLERS.has(text.toLowerCase().replace(/[^\p{L}]/gu, ""));

/** The words around `index` up to sentence punctuation (or a long pause): [first, last]. */
export function sentenceAround(words: CaptionWord[], index: number): [number, number] {
  const ends = (i: number) => /[.!?…]["')\]]*$/.test(words[i].text);
  const gap = (i: number) => words[i].start - words[i - 1].end > 1.5;
  let first = index;
  while (first > 0 && !ends(first - 1) && !gap(first)) first--;
  let last = index;
  while (last < words.length - 1 && !ends(last) && !gap(last + 1)) last++;
  return [first, last];
}

/** For each pause, the index of the word it comes before (words.length after the last word). */
export function pauseSlots(words: CaptionWord[], pauses: TimeSpan[]): number[] {
  return pauses.map((pause) => {
    const middle = (pause.start + pause.end) / 2;
    const index = words.findIndex((word) => word.start >= middle);
    return index < 0 ? words.length : index;
  });
}

export interface TranscriptCuts {
  words: CaptionWord[];
  cutWords: ReadonlySet<number>;
  pauses: TimeSpan[];
  cutPauses: ReadonlySet<number>;
  duration: number;
  /** Seconds of audio left around each cut, so speech isn't clipped. */
  padding: number;
}

function merge(spans: TimeSpan[]): TimeSpan[] {
  const merged: TimeSpan[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end + MIN_KEEP_SECONDS) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

/**
 * The stretches of source time to remove. A run of cut words is removed with
 * the gaps around it, leaving `padding` after the word before and before the
 * word after (from the very start / to the very end when there is none); a cut
 * pause keeps `padding` at each side (none at the file's ends).
 */
export function cutSpans({ words, cutWords, pauses, cutPauses, duration, padding }: TranscriptCuts): TimeSpan[] {
  const spans: TimeSpan[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!cutWords.has(i) || cutWords.has(i - 1)) continue;
    let j = i;
    while (cutWords.has(j + 1)) j++;
    const prev = words[i - 1];
    const next = words[j + 1];
    const start = prev ? Math.max(prev.end, Math.min(words[i].start, prev.end + padding)) : 0;
    const end = next ? Math.min(next.start, Math.max(words[j].end, next.start - padding)) : duration;
    if (end > start) spans.push({ start, end });
  }
  pauses.forEach((pause, k) => {
    if (!cutPauses.has(k)) return;
    const start = pause.start <= EDGE_SECONDS ? 0 : pause.start + padding;
    const end = pause.end >= duration - EDGE_SECONDS ? duration : pause.end - padding;
    if (end - start > 0.02) spans.push({ start, end: Math.min(end, duration) });
  });
  return merge(spans);
}

/** The sections to keep, or null when nothing is cut. Empty when everything is. */
export function keptRanges(cuts: TranscriptCuts): TimeSpan[] | null {
  const removed = cutSpans(cuts);
  if (!removed.length) return null;
  const kept: TimeSpan[] = [];
  let t = 0;
  for (const span of removed) {
    if (span.start - t >= MIN_KEEP_SECONDS) kept.push({ start: t, end: span.start });
    t = Math.max(t, span.end);
  }
  if (cuts.duration - t >= MIN_KEEP_SECONDS) kept.push({ start: t, end: cuts.duration });
  return kept;
}

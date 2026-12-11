// Editing operations for captions (src/captions.ts): fix the text, split and
// merge captions, retime them, add and delete them. All pure: each takes the
// cue list and returns a new one (cues and words are never mutated), so the
// panel can keep earlier lists for undo.
//
// Word timings drive the highlighted word, so edits keep them where they can:
// editing the text aligns the new words with the old ones, and only words that
// didn't exist before get estimated times.

import type { CaptionCue } from "./captions";
import type { CaptionWord } from "./transcribe";

/** The shortest a caption can be made, in seconds. */
export const MIN_CUE_SECONDS = 0.2;
/** How long a caption added by hand lasts, if there's room. */
const NEW_CUE_SECONDS = 1.5;

const replaceAt = <T>(list: T[], index: number, item: T) => list.map((x, i) => (i === index ? item : x));
export const tokenize = (text: string) => text.split(/\s+/).filter(Boolean);
// Compare words ignoring case and punctuation, so "hello," still matches "Hello"
const normalize = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

/** Index pairs [oldIndex, newIndex] of the longest common subsequence of two word lists. */
function matchWords(a: string[], b: string[]): [number, number][] {
  const n = a.length;
  const m = b.length;
  // lengths[i][j] = LCS length of a[i..] and b[j..]
  const lengths = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i][j] = a[i] && a[i] === b[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] && a[i] === b[j]) pairs.push([i++, j++]);
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/** Spreads the time from start to end over words, in proportion to their length. */
function spread(texts: string[], start: number, end: number): CaptionWord[] {
  const weights = texts.map((t) => t.length + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return texts.map((text, i) => {
    const duration = ((end - start) * weights[i]) / total;
    const word = { text, start: t, end: t + duration };
    t += duration;
    return word;
  });
}

/**
 * The cue with its text replaced. Words that match an old word (ignoring case
 * and punctuation) keep its timing; a changed word that replaces one old word
 * takes that word's timing; other new words share out the time of the words
 * they replace, or of their neighbor if they replace nothing. Null if the text
 * is empty.
 */
export function editCueText(cue: CaptionCue, text: string): CaptionCue | null {
  const texts = tokenize(text);
  if (!texts.length) return null;
  const old = cue.words;
  const result: (CaptionWord | null)[] = texts.map(() => null);
  const pairs = matchWords(old.map((w) => normalize(w.text)), texts.map(normalize));
  for (const [i, j] of pairs) result[j] = { ...old[i], text: texts[j] };

  // Fill each run of unmatched new words between two matched ones (or the ends)
  const anchors: [number, number][] = [[-1, -1], ...pairs, [old.length, texts.length]];
  for (let k = 0; k + 1 < anchors.length; k++) {
    const [pi, pj] = anchors[k];
    const [ni, nj] = anchors[k + 1];
    if (nj - pj <= 1) continue; // no new words here
    const oldRun = old.slice(pi + 1, ni);
    if (oldRun.length === nj - pj - 1) {
      // Same number of words: each changed word keeps the timing of the one it replaced
      oldRun.forEach((w, r) => (result[pj + 1 + r] = { ...w, text: texts[pj + 1 + r] }));
      continue;
    }
    let first = pj + 1;
    let last = nj - 1;
    let start = oldRun.length ? oldRun[0].start : pi >= 0 ? old[pi].end : cue.start;
    let end = oldRun.length ? oldRun[oldRun.length - 1].end : ni < old.length ? old[ni].start : cue.end;
    if (end - start < 0.05) {
      // Inserted between two words with no pause: share a neighbor's time
      if (pj >= 0) {
        first = pj;
        start = result[pj]!.start;
        end = Math.max(end, result[pj]!.end);
      } else {
        last = nj;
        end = result[nj]!.end;
      }
    }
    spread(texts.slice(first, last + 1), start, end).forEach((w, r) => (result[first + r] = w));
  }
  return { ...cue, words: result as CaptionWord[] };
}

/** Replaces the text of cue `index`; empty text deletes the cue. */
export function setCueText(cues: CaptionCue[], index: number, text: string): CaptionCue[] {
  const edited = editCueText(cues[index], text);
  return edited ? replaceAt(cues, index, edited) : deleteCue(cues, index);
}

export function deleteCue(cues: CaptionCue[], index: number): CaptionCue[] {
  return cues.filter((_, i) => i !== index);
}

/**
 * Splits cue `index` before word `wordIndex` (1 to word count − 1); the first
 * part ends where the second's first word starts. Null if that's not between
 * two words.
 */
export function splitCue(cues: CaptionCue[], index: number, wordIndex: number): CaptionCue[] | null {
  const cue = cues[index];
  if (wordIndex <= 0 || wordIndex >= cue.words.length) return null;
  const at = cue.words[wordIndex].start;
  const first = { start: cue.start, end: Math.max(at, cue.start + 0.01), words: cue.words.slice(0, wordIndex) };
  const second = { start: first.end, end: Math.max(cue.end, first.end + 0.01), words: cue.words.slice(wordIndex) };
  return [...cues.slice(0, index), first, second, ...cues.slice(index + 1)];
}

/** Joins cue `index` with the one after it. Null if it's the last. */
export function mergeWithNext(cues: CaptionCue[], index: number): CaptionCue[] | null {
  const a = cues[index];
  const b = cues[index + 1];
  if (!b) return null;
  return [...cues.slice(0, index), { start: a.start, end: b.end, words: [...a.words, ...b.words] }, ...cues.slice(index + 2)];
}

/** The range cue `index` can be moved within: from the previous cue's end to the next one's start. */
export function cueBounds(cues: CaptionCue[], index: number) {
  return { min: cues[index - 1]?.end ?? 0, max: cues[index + 1]?.start ?? Infinity };
}

/**
 * Moves cue `index` to start..end, kept between its neighbors and at least
 * MIN_CUE_SECONDS long. Its words are stretched to match, so the highlight
 * follows the new timing.
 */
export function retimeCue(cues: CaptionCue[], index: number, start: number, end: number): CaptionCue[] {
  const cue = cues[index];
  const { min, max } = cueBounds(cues, index);
  let s = Math.max(min, start);
  let e = Math.min(max, end);
  if (e - s < MIN_CUE_SECONDS) {
    // Keep the edge that wasn't moved and push the other one as far as allowed
    if (start !== cue.start) s = Math.max(min, Math.min(s, e - MIN_CUE_SECONDS));
    else e = Math.min(max, Math.max(e, s + MIN_CUE_SECONDS));
    if (e - s < MIN_CUE_SECONDS) return cues; // no room
  }
  const scale = (e - s) / (cue.end - cue.start || 1);
  const map = (t: number) => Math.min(e, Math.max(s, s + (t - cue.start) * scale));
  const words = cue.words.map((w) => ({ ...w, start: map(w.start), end: map(w.end) }));
  return replaceAt(cues, index, { start: s, end: e, words });
}

/**
 * Adds a caption at time t lasting up to NEW_CUE_SECONDS (less if the next one
 * starts sooner). Null if t is inside a caption or there's no room.
 */
export function insertCue(cues: CaptionCue[], t: number, text: string): { cues: CaptionCue[]; index: number } | null {
  const index = cues.findIndex((c) => c.start > t);
  const at = index === -1 ? cues.length : index;
  const prev = cues[at - 1];
  if (prev && prev.end > t) return null;
  const end = Math.min(t + NEW_CUE_SECONDS, cues[at]?.start ?? Infinity);
  if (end - t < MIN_CUE_SECONDS) return null;
  const cue = { start: t, end, words: spread(tokenize(text), t, end) };
  return { cues: [...cues.slice(0, at), cue, ...cues.slice(at)], index: at };
}

/**
 * Moves every caption (and its words) by delta seconds: negative is earlier.
 * Clamped so the first caption doesn't start before 0. Fixes captions that
 * consistently lead or lag the speech.
 */
export function shiftAll(cues: CaptionCue[], delta: number): CaptionCue[] {
  if (!cues.length) return cues;
  const d = Math.max(delta, -cues[0].start);
  if (Math.abs(d) < 1e-6) return cues;
  return cues.map((c) => ({
    start: c.start + d,
    end: c.end + d,
    words: c.words.map((w) => ({ ...w, start: w.start + d, end: w.end + d })),
  }));
}

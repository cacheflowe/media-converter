// Captions from word timestamps: grouping words into short on-screen captions,
// the "highlight" style (bold outlined text, the spoken word popped and colored,
// as in CapCut / TikTok), subtitle file export, and a Mediabunny video `process`
// hook that burns them in. The same draw function renders the player preview
// and the export, so what you preview is what gets encoded.
//
// The panel edits source-audio times; captionTiming.ts maps them to the edited
// video timeline for previews, subtitle files and burn-in.

import { VideoSample, type ConversionVideoOptions } from "mediabunny";
import type { CaptionWord } from "./transcribe";

export type CaptionCue = { start: number; end: number; words: CaptionWord[] };

export type CaptionStyle = {
  position: "bottom" | "middle" | "top";
  size: "small" | "medium" | "large";
  /** Fill color of the word being spoken, or null to leave it white. */
  highlight: string | null;
  uppercase: boolean;
};

export const HIGHLIGHT_COLORS: Record<string, string | null> = {
  yellow: "#ffe600",
  green: "#3dff6e",
  pink: "#ff4fa3",
  cyan: "#3de8ff",
  none: null,
};

const MAX_WORDS = 4;
const MAX_CHARS = 24;
const MAX_GAP = 0.6; // a pause this long starts a new caption
const HOLD = 0.25; // keep a caption up this long after its last word (unless the next one starts)

/** Groups words into short captions, breaking on pauses, sentence ends and length. */
export function groupCaptions(words: CaptionWord[]): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let current: CaptionWord[] = [];
  const flush = () => {
    if (!current.length) return;
    cues.push({ start: current[0].start, end: current[current.length - 1].end, words: current });
    current = [];
  };
  for (const word of words) {
    const prev = current[current.length - 1];
    const chars = current.reduce((n, w) => n + w.text.length + 1, 0) + word.text.length;
    if (prev && (word.start - prev.end > MAX_GAP || current.length >= MAX_WORDS || chars > MAX_CHARS)) flush();
    current.push(word);
    if (/[.!?…]["')\]]?$/.test(word.text)) flush();
  }
  flush();
  // Hold each caption briefly, without overlapping the next
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1];
    cues[i].end = Math.min(cues[i].end + HOLD, next ? next.start : Infinity);
  }
  return cues;
}

/** The caption on screen at time t (binary search; cues are sorted and don't overlap). */
export function findCue(cues: CaptionCue[], t: number): CaptionCue | null {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < cues[mid].start) hi = mid - 1;
    else if (t >= cues[mid].end) lo = mid + 1;
    else return cues[mid];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const FONT_STACK = `"Montserrat", "Arial Black", "Helvetica Neue", Arial, system-ui, sans-serif`;
const SIZE_FACTOR = { small: 0.055, medium: 0.07, large: 0.09 };
const POSITION_Y = { bottom: 0.8, middle: 0.5, top: 0.2 };
const MAX_LINE_WIDTH = 0.86;
const POP_SECONDS = 0.15;
const ENTER_SECONDS = 0.1;

const easeOut = (k: number) => 1 - (1 - k) * (1 - k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

type Rect = { x: number; y: number; width: number; height: number };

/**
 * Draws a caption at time t inside `rect` (the video frame, in the context's
 * pixels). Up to two centered lines; the font shrinks if a word still won't fit.
 */
export function drawCaption(ctx: CanvasRenderingContext2D, rect: Rect, cue: CaptionCue, t: number, style: CaptionStyle) {
  const words = cue.words.map((w) => (style.uppercase ? w.text.toUpperCase() : w.text));
  const maxWidth = rect.width * MAX_LINE_WIDTH;
  let fontSize = Math.min(rect.width, rect.height) * SIZE_FACTOR[style.size];

  ctx.save();
  const setFont = () => (ctx.font = `900 ${fontSize}px ${FONT_STACK}`);
  setFont();

  // Wrap into lines; if more than two lines are needed (or one word is too
  // wide), shrink and try again
  let lines: number[][] = [];
  let widths: number[] = [];
  let space = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    widths = words.map((w) => ctx.measureText(w).width);
    space = ctx.measureText(" ").width;
    lines = [[]];
    let lineWidth = 0;
    for (let i = 0; i < words.length; i++) {
      const line = lines[lines.length - 1];
      const add = (line.length ? space : 0) + widths[i];
      if (line.length && lineWidth + add > maxWidth) {
        lines.push([i]);
        lineWidth = widths[i];
      } else {
        line.push(i);
        lineWidth += add;
      }
    }
    if (lines.length <= 2 && Math.max(...widths) <= maxWidth) break;
    fontSize *= 0.85;
    setFont();
  }

  // The whole caption pops in slightly when it appears
  const enter = easeOut(clamp01((t - cue.start) / ENTER_SECONDS));
  const lineHeight = fontSize * 1.18;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height * POSITION_Y[style.position];
  ctx.translate(centerX, centerY);
  ctx.scale(0.88 + 0.12 * enter, 0.88 + 0.12 * enter);
  ctx.globalAlpha = enter;

  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  const stroke = fontSize * 0.2;

  // The word being spoken: from its start until the next word starts
  const activeIndex = cue.words.findIndex((w, i) => t >= w.start && t < (cue.words[i + 1]?.start ?? cue.end));

  const top = -((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, li) => {
    const lineWidth = line.reduce((n, i, k) => n + widths[i] + (k ? space : 0), 0);
    let x = -lineWidth / 2;
    const y = top + li * lineHeight;
    for (const i of line) {
      const wordX = x + widths[i] / 2;
      x += widths[i] + space;
      const active = i === activeIndex;
      const pop = active ? 1.06 + 0.1 * (1 - easeOut(clamp01((t - cue.words[i].start) / POP_SECONDS))) : 1;
      ctx.save();
      ctx.translate(wordX, y);
      ctx.scale(pop, pop);
      // Outline with a soft drop shadow, then the fill on top without it
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = fontSize * 0.18;
      ctx.shadowOffsetY = fontSize * 0.06;
      ctx.lineWidth = stroke;
      ctx.strokeStyle = "#000";
      ctx.strokeText(words[i], 0, 0);
      ctx.shadowColor = "transparent";
      ctx.fillStyle = active && style.highlight ? style.highlight : "#fff";
      ctx.fillText(words[i], 0, 0);
      ctx.restore();
    }
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Subtitle files
// ---------------------------------------------------------------------------

function stamp(seconds: number, separator: "," | ".") {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}${separator}${pad(ms % 1000, 3)}`;
}

const cueText = (cue: CaptionCue) => cue.words.map((w) => w.text).join(" ");

export function toSrt(cues: CaptionCue[]) {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${cueText(c)}\n`).join("\n");
}

export function toVtt(cues: CaptionCue[]) {
  return `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${cueText(c)}\n`).join("\n")}`;
}

// ---------------------------------------------------------------------------
// Burn-in
// ---------------------------------------------------------------------------

type VideoProcess = NonNullable<ConversionVideoOptions["process"]>;

/**
 * Draws captions onto each frame, then hands it to `inner`. Place it before any
 * step that retimes frames (sections, speed), so `toCaptionTime` only has to undo
 * the conversion's trim offset and map to the caption timeline. Frames without
 * a caption pass through untouched.
 */
export function createCaptionProcess(
  cues: CaptionCue[],
  style: CaptionStyle,
  toCaptionTime: (timestamp: number) => number | null,
  inner: VideoProcess | undefined,
): VideoProcess {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  return async (sample: VideoSample) => {
    const t = toCaptionTime(sample.timestamp);
    const cue = t === null ? null : findCue(cues, t);
    if (!cue || t === null) return inner ? inner(sample) : sample;
    if (canvas.width !== sample.displayWidth || canvas.height !== sample.displayHeight) {
      canvas.width = sample.displayWidth;
      canvas.height = sample.displayHeight;
    }
    // Clear first: a transparent frame (background removed) would show the last one
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // sample.draw() applies rotation metadata, so coordinates are in display space
    sample.draw(ctx, 0, 0);
    drawCaption(ctx, { x: 0, y: 0, width: canvas.width, height: canvas.height }, cue, t, style);
    // VideoSample copies the canvas on construction, so reusing it is safe
    const captioned = new VideoSample(canvas, { timestamp: sample.timestamp, duration: sample.duration });
    if (!inner) return captioned;
    const result = await inner(captioned);
    // Close our frame unless the inner step passed it on
    const passedOn = result === captioned || (Array.isArray(result) && result.includes(captioned));
    if (!passedOn) captioned.close();
    return result;
  };
}

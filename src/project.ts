// The project format: what is being edited, independent of any screen. It names
// its media files (their contents are stored separately, see src/projectStore.ts)
// and lists the kept pieces, which may come from several files in any order.
// It opens on the timeline. Time Crop, which the timeline replaced, saved one file with its sections.

import type { CaptionCue } from "./captions";
import type { PieceCrop } from "./timelineCrop";

export type ProjectMedia = {
  id: string;
  name: string;
  size: number;
  type: string;
  /** Seconds. Recognizes a re-chosen file that a phone re-encoded to another size. */
  duration: number;
};

/** One kept stretch of a media file, in seconds of that file. */
export type ProjectPiece = { media: string; start: number; end: number; label?: string; crop?: PieceCrop };

export type Project = {
  version: 1;
  id: string;
  updatedAt: number;
  media: ProjectMedia[];
  /** The kept pieces, in the order they play (Time Crop: the order they were made). */
  pieces: ProjectPiece[];
  /** Where it was edited. Missing or "trim": in Time Crop, before the timeline replaced it. */
  screen?: ProjectScreen;
  /** Which piece is selected. (Time Crop could also be switched off.) */
  trim: { enabled: boolean; active: number };
  /** The timeline's output settings, by field. */
  output?: Record<string, string | boolean>;
  /** The timeline's captions, in seconds of their media file. An empty list: transcribed, nothing said. */
  captions?: ProjectCaptions[];
  captionStyle?: Record<string, string | boolean>;
  /** The timeline's added audio. */
  sounds?: ProjectSound[];
  /** Volume of the clips' own sound, 0 to 1. */
  clipVolume?: number;
  /** The timeline's voice cleanup settings, by field. */
  voice?: Record<string, string | boolean>;
};

export type ProjectCaptions = { media: string; cues: CaptionCue[] };

/** An audio file placed at `at` seconds on the timeline; `start` and `end` are seconds of the file. */
export type ProjectSound = {
  media: string;
  at: number;
  start: number;
  end: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
};

export type ProjectScreen = "trim" | "timeline";

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Inside the picture, give or take a rounding error, and not empty. */
const isCrop = (v: unknown) => isObject(v) && isTime(v.x) && isTime(v.y) && isTime(v.width) && isTime(v.height)
  && v.width > 0 && v.height > 0 && v.x + v.width < 1.001 && v.y + v.height < 1.001 && (v.free === undefined || typeof v.free === "boolean");

/** Checks a stored project. Null for anything this version can't read (damaged, or from a newer version). */
export function readProject(value: unknown): Project | null {
  if (!isObject(value) || value.version !== 1 || typeof value.id !== "string" || !isTime(value.updatedAt)) return null;
  const { media, pieces, trim } = value;
  if (!Array.isArray(media) || !media.length || !Array.isArray(pieces) || !pieces.length || !isObject(trim)) return null;
  const mediaOk = media.every((m) => isObject(m) && typeof m.id === "string" && typeof m.name === "string"
    && typeof m.type === "string" && isTime(m.size) && isTime(m.duration));
  if (!mediaOk) return null;
  const ids = new Set(media.map((m) => m.id));
  const piecesOk = pieces.every((p) => isObject(p) && ids.has(p.media) && isTime(p.start) && isTime(p.end)
    && p.end > p.start && (p.label === undefined || typeof p.label === "string") && (p.crop === undefined || isCrop(p.crop)));
  if (!piecesOk || typeof trim.enabled !== "boolean" || !isTime(trim.active) || trim.active >= pieces.length) return null;
  if (value.screen !== undefined && value.screen !== "trim" && value.screen !== "timeline") return null;
  if (![value.output, value.captionStyle, value.voice].every((fields) => fields === undefined
    || (isObject(fields) && Object.values(fields).every((v) => typeof v === "string" || typeof v === "boolean")))) return null;
  const isLevel = (v: unknown) => isTime(v) && v <= 1;
  if (value.clipVolume !== undefined && !isLevel(value.clipVolume)) return null;
  if (value.sounds !== undefined && !(Array.isArray(value.sounds) && value.sounds.every((s) => isObject(s) && ids.has(s.media)
    && [s.at, s.start, s.end, s.fadeIn, s.fadeOut].every(isTime) && (s.end as number) > (s.start as number) && isLevel(s.volume)))) return null;
  const isSpan = (v: unknown) => isObject(v) && isTime(v.start) && isTime(v.end) && v.end >= v.start;
  if (value.captions !== undefined && !(Array.isArray(value.captions) && value.captions.every((c) => isObject(c) && ids.has(c.media)
    && Array.isArray(c.cues) && c.cues.every((cue) => isSpan(cue) && Array.isArray(cue.words) && cue.words.length > 0
      && cue.words.every((word: unknown) => isSpan(word) && typeof (word as { text: unknown }).text === "string"))))) return null;
  return value as Project;
}

// The timeline's edits, as plain functions on an ordered list of pieces. Pieces
// are never changed in place, so every step can be kept for undo.
import type { PieceCrop } from "./timelineCrop";
import type { SequenceClip } from "./videoSequence";

/** One kept stretch of a clip, in seconds of that clip. */
export type TimelinePiece = {
  id: number;
  clip: SequenceClip;
  start: number;
  end: number;
  /** The part of the picture that is shown. Missing: all of it. */
  crop?: PieceCrop;
};

/** Shortest piece, in seconds. */
export const MIN_PIECE = 0.1;

let nextId = 1;
export const newPiece = (clip: SequenceClip, start = clip.start, end = clip.end, crop?: PieceCrop): TimelinePiece => ({
  id: nextId++,
  clip,
  start: Math.max(clip.firstTimestamp, start),
  end: Math.min(clip.duration, end),
  ...(crop ? { crop } : {}),
});

export const pieceLength = (piece: TimelinePiece) => piece.end - piece.start;

const spliced = <T>(list: T[], at: number, remove: number, ...add: T[]) => [...list.slice(0, at), ...add, ...list.slice(at + remove)];

export const removePiece = (pieces: TimelinePiece[], index: number) => spliced(pieces, index, 1);

/** Where each piece starts on the timeline. */
export function pieceOffsets(pieces: TimelinePiece[]): number[] {
  let at = 0;
  return pieces.map((piece) => {
    const offset = at;
    at += pieceLength(piece);
    return offset;
  });
}

/** Cuts the piece under `time` in two. Null when that would leave a piece too short. */
export function splitPiece(pieces: TimelinePiece[], index: number, time: number): TimelinePiece[] | null {
  const piece = pieces[index];
  if (!piece) return null;
  const at = piece.start + time - pieceOffsets(pieces)[index];
  if (at - piece.start < MIN_PIECE || piece.end - at < MIN_PIECE) return null;
  return spliced(pieces, index, 1, { ...piece, end: at }, newPiece(piece.clip, at, piece.end, piece.crop));
}

/** Moves one edge of a piece to `time` in its clip, within the clip and the shortest length. */
export function trimPiece(pieces: TimelinePiece[], index: number, edge: "start" | "end", time: number): TimelinePiece[] {
  const piece = pieces[index];
  const next = edge === "start"
    ? { ...piece, start: Math.max(piece.clip.firstTimestamp, Math.min(time, piece.end - MIN_PIECE)) }
    : { ...piece, end: Math.min(piece.clip.duration, Math.max(time, piece.start + MIN_PIECE)) };
  return spliced(pieces, index, 1, next);
}

export function movePiece(pieces: TimelinePiece[], from: number, to: number): TimelinePiece[] {
  return spliced(removePiece(pieces, from), to, 0, pieces[from]);
}

export function duplicatePiece(pieces: TimelinePiece[], index: number): TimelinePiece[] {
  const { clip, start, end, crop } = pieces[index];
  return spliced(pieces, index + 1, 0, newPiece(clip, start, end, crop));
}

/** Sets a piece's crop; undefined shows the whole picture. */
export function cropPiece(pieces: TimelinePiece[], id: number, crop: PieceCrop | undefined): TimelinePiece[] {
  return pieces.map((piece) => {
    if (piece.id !== id) return piece;
    const { crop: _, ...rest } = piece;
    return crop ? { ...rest, crop } : rest;
  });
}

/** Undo and redo over whole states. Quick repeats of one `kind` (held keys) count as a single step. */
export function createHistory<T>(initial: T, limit = 100) {
  let past: T[] = [];
  let future: T[] = [];
  let current = initial;
  let last = { kind: "", at: 0 };
  return {
    get: () => current,
    push(next: T, kind = "") {
      const now = performance.now();
      const repeats = kind !== "" && kind === last.kind && now - last.at < 1000;
      if (!repeats) past = [...past, current].slice(-limit);
      last = { kind, at: now };
      future = [];
      current = next;
    },
    /** Changes the current state without a new step, e.g. while typing. */
    replace(next: T) { current = next; },
    /** Goes back a step without keeping it for redo. */
    drop() {
      if (past.length) current = past.pop()!;
      last = { kind: "", at: 0 };
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    undo() {
      if (!past.length) return current;
      future.push(current);
      current = past.pop()!;
      last = { kind: "", at: 0 };
      return current;
    },
    redo() {
      if (!future.length) return current;
      past.push(current);
      current = future.pop()!;
      last = { kind: "", at: 0 };
      return current;
    },
    reset(state: T) {
      past = [];
      future = [];
      current = state;
      last = { kind: "", at: 0 };
    },
  };
}

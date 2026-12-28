// Subject tracking: follows a person through a video and plans a crop window
// that moves with them ("auto-reframe").
//
//  1. analyzePeople() decodes the video small, detects people a few times a
//     second and splits it into shots, so the window jumps at a cut instead of
//     sliding across it.
//  2. Within a shot, detections are linked into one track per person. The main
//     person is the one who is largest, most central and longest on screen;
//     pins (a point in the frame at a time) pick someone else, or hold the
//     window still where there is nobody.
//  3. planCropPath() turns the chosen person's positions into a smooth camera
//     move: small movements are ignored, larger ones are followed gently. The
//     whole shot is known up front, so the smoothing doesn't lag behind.
//
// Everything is in fractions (0–1) of the frame. Detection is injected, so the
// logic can be tested without the model.

import { CanvasSink, type InputVideoTrack } from "mediabunny";
import type { DetectPeople, PersonBox } from "./personDetector";
import { createCutDetector, frameDifference, frameSignature, sceneParams, type FrameSignature } from "./sceneDetect";

/** The people in one analyzed frame. */
export interface PeopleSample {
  time: number;
  people: PersonBox[];
}

/** One continuous shot, and one track per person in it (`boxes` lines up with `samples`). */
export interface Shot {
  start: number;
  samples: PeopleSample[];
  tracks: PersonTrack[];
}

export interface PersonTrack {
  boxes: (PersonBox | null)[];
  /** How much of a main subject this person is within the shot. */
  weight: number;
}

export interface PeopleAnalysis {
  /** The analyzed part of the video, in seconds. */
  start: number;
  end: number;
  shots: Shot[];
}

/** From `time` on (to the next pin or cut), follow whoever is at this point, or hold there if nobody is. */
export interface SubjectPin {
  time: number;
  x: number;
  y: number;
}

export type CameraMotion = "smooth" | "balanced" | "quick";

/** `slack`: movement ignored, as a share of the window. `sigma`: smoothing, in seconds. */
const MOTION: Record<CameraMotion, { slack: number; sigma: number }> = {
  smooth: { slack: 0.12, sigma: 0.8 },
  balanced: { slack: 0.07, sigma: 0.45 },
  quick: { slack: 0.03, sigma: 0.2 },
};

const ANALYSIS_WIDTH = 512;
/** Seconds between analyzed frames. */
const SAMPLE_INTERVAL = 0.125;
/** A person unseen for longer than this starts a new track (seconds). */
const MAX_GAP = 1;
/** Shortest shot, so a flash doesn't make the window jump twice (seconds). */
const MIN_SHOT = 0.4;
/** Where the window sits on someone taller than it: their head is kept near the top. */
const HEAD_POSITION = 0.42;
const EPSILON = 1e-4;

const centerX = (b: PersonBox) => b.x + b.width / 2;
const centerY = (b: PersonBox) => b.y + b.height / 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// --- 1. Analysis ---

export interface AnalyzeOptions {
  detect: DetectPeople;
  /** Part of the video to analyze, in seconds. */
  start: number;
  end: number;
  signal?: AbortSignal;
  /** 0–1 */
  onProgress?: (fraction: number) => void;
}

/** Finds the shots and the people in them. Rejects with an AbortError when `signal` aborts. */
export async function analyzePeople(track: InputVideoTrack, o: AnalyzeOptions): Promise<PeopleAnalysis> {
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const scale = Math.min(1, ANALYSIS_WIDTH / Math.max(width, height));
  const sink = new CanvasSink(track, {
    width: Math.max(2, Math.round(width * scale)),
    height: Math.max(2, Math.round(height * scale)),
    fit: "fill",
    poolSize: 2,
  });
  const thumb = document.createElement("canvas");
  thumb.width = 48;
  thumb.height = 27;
  const thumbCtx = thumb.getContext("2d", { willReadFrequently: true })!;
  // Sensitive, since the two mistakes aren't equal: a missed cut makes the window slide
  // across the frame, while a false one hardly shows (the person is still where they were)
  const { threshold, contrast } = sceneParams("high");
  const isCut = createCutDetector(threshold, MIN_SHOT, contrast);

  const shots: Shot[] = [];
  let previous: FrameSignature | null = null;
  let nextSample = -Infinity;
  let lastBreak = performance.now();
  for await (const { canvas, timestamp } of sink.canvases(o.start, o.end)) {
    o.signal?.throwIfAborted();
    // Every frame is compared for cuts; only some are searched for people
    thumbCtx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    const signature = frameSignature(thumbCtx.getImageData(0, 0, thumb.width, thumb.height).data);
    if (!previous || isCut(timestamp, frameDifference(previous, signature))) {
      shots.push({ start: timestamp, samples: [], tracks: [] });
      nextSample = -Infinity;
    }
    previous = signature;
    if (timestamp >= nextSample - EPSILON) {
      shots[shots.length - 1].samples.push({ time: timestamp, people: o.detect(canvas) });
      nextSample = timestamp + SAMPLE_INTERVAL;
      o.onProgress?.(clamp((timestamp - o.start) / Math.max(EPSILON, o.end - o.start), 0, 1));
    }
    // Detection blocks the page, so let it paint and take clicks
    if (performance.now() - lastBreak > 50) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      lastBreak = performance.now();
    }
  }
  o.signal?.throwIfAborted();
  for (const shot of shots) shot.tracks = trackPeople(shot.samples);
  o.onProgress?.(1);
  return { start: o.start, end: o.end, shots };
}

// --- 2. Tracks ---

function overlap(a: PersonBox, b: PersonBox) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.width * a.height + b.width * b.height - w * h);
}

/** How likely two boxes are the same person (0 = not): overlap, or a short hop at a similar size. */
function similarity(a: PersonBox, b: PersonBox) {
  const iou = overlap(a, b);
  if (iou > 0.1) return iou;
  const reach = 0.7 * Math.max(a.width, b.width);
  const distance = Math.hypot(centerX(a) - centerX(b), centerY(a) - centerY(b));
  const size = Math.min(a.height, b.height) / Math.max(a.height, b.height);
  return distance < reach && size > 0.6 ? 0.1 * (1 - distance / reach) + EPSILON : 0;
}

/** Links the detections of one shot into a track per person, most prominent first. */
export function trackPeople(samples: PeopleSample[]): PersonTrack[] {
  const tracks: { boxes: (PersonBox | null)[]; last: PersonBox; lastTime: number; weight: number }[] = [];
  samples.forEach(({ time, people }, i) => {
    const pairs = tracks
      .filter((t) => time - t.lastTime <= MAX_GAP)
      .flatMap((track) => people.map((person) => ({ track, person, score: similarity(track.last, person) })))
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score);
    const matchedTracks = new Set<object>();
    const matchedPeople = new Set<PersonBox>();
    const add = (track: (typeof tracks)[number], person: PersonBox) => {
      track.boxes[i] = track.last = person;
      track.lastTime = time;
      // Large, confident and central people are likelier to be the subject
      track.weight += Math.sqrt(person.width * person.height) * person.score * (1 - Math.abs(centerX(person) - 0.5));
    };
    for (const { track, person } of pairs) {
      if (matchedTracks.has(track) || matchedPeople.has(person)) continue;
      matchedTracks.add(track);
      matchedPeople.add(person);
      add(track, person);
    }
    for (const person of people) {
      if (matchedPeople.has(person)) continue;
      const track = { boxes: samples.map(() => null), last: person, lastTime: time, weight: 0 };
      tracks.push(track);
      add(track, person);
    }
  });
  return tracks.map(({ boxes, weight }) => ({ boxes, weight })).sort((a, b) => b.weight - a.weight);
}

/** The shot on screen at `time`. */
export function shotAt(analysis: PeopleAnalysis, time: number): Shot | null {
  let found: Shot | null = analysis.shots[0] ?? null;
  for (const shot of analysis.shots) {
    if (shot.start > time + EPSILON) break;
    found = shot;
  }
  return found;
}

/** The people on screen around `time`, most prominent first. */
export function peopleAt(shot: Shot, time: number): { track: PersonTrack; box: PersonBox }[] {
  return shot.tracks.flatMap((track) => {
    let best: PersonBox | null = null;
    let bestGap = 0.5;
    track.boxes.forEach((box, i) => {
      const gap = Math.abs(shot.samples[i].time - time);
      if (box && gap <= bestGap) {
        best = box;
        bestGap = gap;
      }
    });
    return best ? [{ track, box: best }] : [];
  });
}

/** The person at a pin, preferring the one whose center is nearest. */
export function personAtPin(shot: Shot, pin: SubjectPin): PersonTrack | null {
  const hits = peopleAt(shot, pin.time)
    .filter(({ box }) => pin.x >= box.x && pin.x <= box.x + box.width && pin.y >= box.y && pin.y <= box.y + box.height)
    .map(({ track, box }) => ({ track, distance: Math.hypot(centerX(box) - pin.x, centerY(box) - pin.y) }))
    .sort((a, b) => a.distance - b.distance);
  return hits[0]?.track ?? null;
}

// --- 3. Camera path ---

type Point = { x: number; y: number };

export interface CropPathOptions {
  /** Size of the crop window, as fractions of the frame. */
  width: number;
  height: number;
  /** Center of the window where there's nobody to follow. */
  rest: Point;
  pins: SubjectPin[];
  motion: CameraMotion;
}

/** Top-left corner of the crop window at a source time, as fractions of the frame. */
export type CropPath = (time: number) => Point;

/**
 * The point to aim at in samples `from`–`to`: the first track of `order`, then the
 * others wherever nobody ahead of them has been on screen for a while (someone
 * leaves and another person takes over). Null where nobody is.
 */
function aimPoints(shot: Shot, from: number, to: number, order: PersonTrack[], windowHeight: number) {
  const aim: (Point | null)[] = new Array(to - from).fill(null);
  const timeOf = (i: number) => shot.samples[from + i].time;
  const pointOf = (b: PersonBox): Point => ({ x: centerX(b), y: Math.min(centerY(b), b.y + HEAD_POSITION * windowHeight) });
  for (const track of order) {
    for (let i = 0; i < aim.length; ) {
      if (aim[i]) {
        i++;
        continue;
      }
      let end = i;
      while (end < aim.length && !aim[end]) end++;
      // The empty stretch reaches from the last person seen to the next one
      const length = timeOf(Math.min(end, aim.length - 1)) - timeOf(Math.max(0, i - 1));
      if (end - i === aim.length || length > MAX_GAP) {
        for (let k = i; k < end; k++) {
          const box = track.boxes[from + k];
          if (box) aim[k] = pointOf(box);
        }
      }
      i = end;
    }
  }
  return aim;
}

/** Fills the gaps: straight lines between known points, held at both ends. */
function fillGaps(aim: (Point | null)[], times: number[], rest: Point): Point[] {
  const known = aim.flatMap((p, i) => (p ? [i] : []));
  if (!known.length) return aim.map(() => rest);
  let k = 0;
  return aim.map((p, i) => {
    if (p) return p;
    while (k < known.length && known[k] < i) k++;
    const before = known[k - 1];
    const after = known[k];
    if (before === undefined) return aim[after]!;
    if (after === undefined) return aim[before]!;
    const f = (times[i] - times[before]) / (times[after] - times[before]);
    const [a, b] = [aim[before]!, aim[after]!];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  });
}

/** Ignores movement within `slack`, then smooths what's left with a Gaussian over time. */
export function smoothMove(values: number[], times: number[], slack: number, sigma: number): number[] {
  if (!values.length) return [];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // Someone who stays about where they are gets a still camera
  if (hi - lo <= slack * 2) return values.map(() => (lo + hi) / 2);
  const follow = (list: number[]) => {
    let camera = list[0];
    return list.map((v) => (camera = clamp(camera, v - slack, v + slack)));
  };
  // Averaged with the same pass run backwards, so the camera neither trails nor leads
  const backwards = follow([...values].reverse()).reverse();
  const lazy = follow(values).map((v, i) => (v + backwards[i]) / 2);
  const reach = sigma * 3;
  let first = 0;
  return lazy.map((_, i) => {
    while (times[i] - times[first] > reach) first++;
    let sum = 0;
    let total = 0;
    for (let j = first; j < lazy.length && times[j] - times[i] <= reach; j++) {
      const weight = Math.exp(-0.5 * ((times[j] - times[i]) / sigma) ** 2);
      sum += lazy[j] * weight;
      total += weight;
    }
    return sum / total;
  });
}

/** Plans the window's position over the analyzed part of the video. */
export function planCropPath(analysis: PeopleAnalysis, o: CropPathOptions): CropPath {
  const { slack, sigma } = MOTION[o.motion];
  const pins = [...o.pins].sort((a, b) => a.time - b.time);
  const limit = (p: Point): Point => ({
    x: clamp(p.x - o.width / 2, 0, Math.max(0, 1 - o.width)),
    y: clamp(p.y - o.height / 2, 0, Math.max(0, 1 - o.height)),
  });

  const plans = analysis.shots.map((shot, s) => {
    const times = shot.samples.map((x) => x.time);
    const shotEnd = analysis.shots[s + 1]?.start ?? Infinity;
    const shotPins = pins.filter((p) => p.time >= shot.start - EPSILON && p.time < shotEnd - EPSILON);

    // Each pin rules from its time to the next one; the first also covers the start of the shot
    const targets: Point[] = [];
    const segments = shotPins.length ? shotPins : [null];
    segments.forEach((pin, n) => {
      const next = segments[n + 1];
      const nextIndex = next ? times.findIndex((t) => t >= next.time - EPSILON) : -1;
      const from = targets.length;
      const to = nextIndex < 0 ? times.length : nextIndex;
      if (to <= from) return;
      const chosen = pin && personAtPin(shot, pin);
      if (pin && !chosen) {
        for (let i = from; i < to; i++) targets.push({ x: pin.x, y: pin.y });
        return;
      }
      const order = chosen ? [chosen, ...shot.tracks.filter((t) => t !== chosen)] : shot.tracks;
      targets.push(...fillGaps(aimPoints(shot, from, to, order, o.height), times.slice(from, to), o.rest));
    });

    // Limit before smoothing, so the camera eases to a stop at the edge of the frame
    const corners = targets.map(limit);
    const xs = smoothMove(corners.map((p) => p.x), times, slack * o.width, sigma);
    const ys = smoothMove(corners.map((p) => p.y), times, slack * o.height, sigma);
    return { start: shot.start, times, xs, ys };
  });

  return (time) => {
    let plan = plans[0];
    for (const p of plans) {
      if (p.start > time + EPSILON) break;
      plan = p;
    }
    if (!plan?.times.length) return limit(o.rest);
    const { times, xs, ys } = plan;
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (times[mid] <= time) lo = mid;
      else hi = mid - 1;
    }
    const next = Math.min(lo + 1, times.length - 1);
    const f = next === lo ? 0 : clamp((time - times[lo]) / (times[next] - times[lo]), 0, 1);
    return { x: xs[lo] + (xs[next] - xs[lo]) * f, y: ys[lo] + (ys[next] - ys[lo]) * f };
  };
}

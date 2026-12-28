// "Follow a person" in the video workspace's Crop / Frame panel: finds the people
// in the video (src/subjectTracking.ts), moves the crop box with the main one
// during playback, and gives exports the same moving crop.
//
// The workspace owns the crop box and its size; this module decides where it is.

import type { Input } from "mediabunny";
import { logger } from "./logger";
import { getPersonDetector, type DetectPeople } from "./personDetector";
import type { ModelProgress } from "./onnxRuntime";
import {
  analyzePeople,
  peopleAt,
  personAtPin,
  planCropPath,
  shotAt,
  type CameraMotion,
  type CropPath,
  type PeopleAnalysis,
  type SubjectPin,
} from "./subjectTracking";
import type { ToolkitRoot } from "./toolkitCore";

export interface FollowPanelDeps {
  getInput(): Input | null;
  media: HTMLVideoElement;
  /** The part of the video that will be exported, in seconds. */
  getSpan(): { start: number; end: number };
  /** The crop box as fractions of the frame, or null when there is no crop. */
  getWindow(): { x: number; y: number; width: number; height: number } | null;
  /** Moves the crop box's top-left corner (fractions of the frame). */
  moveWindow(x: number, y: number): void;
  /** Following started or stopped driving the crop box. */
  onActive(active: boolean): void;
}

export interface FollowPanel {
  /** The crop box changed size: plan its moves again. */
  windowResized(): void;
  /** The user moved the box: follow whoever is under it, or hold it there. */
  windowMoved(): void;
  /**
   * The crop's moves for an export, finding people first if that hasn't been done
   * for this part of the video. Null when following is off or has nothing to do.
   */
  prepare(onStatus: (message: string) => void, signal: AbortSignal): Promise<CropPath | null>;
  /** Turns following on and finds the people. */
  start(): void;
  /** Turns following off. */
  stop(): void;
  /** A new video was loaded: forget the people of the old one. */
  reset(): void;
}

/** Pins closer together than this replace each other (seconds). */
const SAME_MOMENT = 0.3;
const TOLERANCE = 0.05;

export function createFollowPanel(
  root: ToolkitRoot,
  deps: FollowPanelDeps,
  loadDetector: (onProgress: ModelProgress) => Promise<DetectPeople> = getPersonDetector,
): FollowPanel {
  const g = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id) as T | null;
    if (!el) throw new Error(`Missing follow panel element #${id}.`);
    return el;
  };
  const enable = g<HTMLInputElement>("crop-follow-enable");
  const findBtn = g<HTMLButtonElement>("crop-follow-find");
  const cancelBtn = g<HTMLButtonElement>("crop-follow-cancel");
  const nextBtn = g<HTMLButtonElement>("crop-follow-next");
  const progress = g<HTMLProgressElement>("crop-follow-progress");
  const status = g<HTMLElement>("crop-follow-status");
  const motions = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="crop-follow-motion"]'));
  const { media } = deps;

  let analysis: PeopleAnalysis | null = null;
  let path: CropPath | null = null;
  let pins: SubjectPin[] = [];
  let rest = { x: 0.5, y: 0.5 };
  let running: { promise: Promise<void>; controller: AbortController; listeners: Set<(message: string) => void> } | null = null;
  let frameRequest = 0;

  const motion = () => (motions.find((r) => r.checked)?.value ?? "balanced") as CameraMotion;
  const hasRoom = () => {
    const w = deps.getWindow();
    return !!w && (w.width < 0.995 || w.height < 0.995);
  };
  const covers = (span: { start: number; end: number }) =>
    !!analysis && analysis.start <= span.start + TOLERANCE && analysis.end >= span.end - TOLERANCE;

  function describe() {
    if (running) return;
    if (!hasRoom()) {
      status.textContent = "The crop covers the whole frame, so there's no room to move. Make the box smaller, or pick a Social Format.";
      return;
    }
    if (!analysis) {
      status.textContent = "Find people to preview the move. Exporting does it for you if you skip this.";
      return;
    }
    const withPeople = analysis.shots.filter((s) => s.tracks.length).length;
    const total = analysis.shots.length;
    status.textContent = !withPeople
      ? "No people found, so the crop stays where you put it."
      : total === 1
        ? "Following the main person. Play the video to check the move."
        : `Following the main person in ${withPeople < total ? `${withPeople} of ${total}` : total === 2 ? "both" : `all ${total}`} shots. Play the video to check the move.`;
  }

  /** Puts the box where it belongs at the player's current time. */
  function show() {
    if (!path || !enable.checked) return;
    const { x, y } = path(media.currentTime);
    deps.moveWindow(x, y);
  }

  function animate() {
    cancelAnimationFrame(frameRequest);
    if (!path || !enable.checked) return;
    show();
    if (!media.paused && !media.ended) frameRequest = requestAnimationFrame(animate);
  }
  for (const event of ["play", "seeked", "timeupdate", "pause"]) media.addEventListener(event, animate);

  function replan() {
    const w = deps.getWindow();
    path = analysis && enable.checked && w && hasRoom()
      ? planCropPath(analysis, { width: w.width, height: w.height, rest, pins, motion: motion() })
      : null;
    nextBtn.hidden = !path || !analysis?.shots.some((s) => s.tracks.length > 1);
    deps.onActive(path !== null);
    describe();
    animate();
  }

  function setBusy(busy: boolean) {
    findBtn.disabled = busy;
    cancelBtn.hidden = !busy;
    progress.hidden = !busy;
  }

  /** Finds the people in the part of the video that will be exported. */
  function analyze(): Promise<void> {
    if (running) return running.promise;
    const controller = new AbortController();
    const listeners = new Set<(message: string) => void>();
    const say = (message: string, fraction?: number) => {
      if (controller.signal.aborted) return;
      status.textContent = message;
      if (fraction === undefined) progress.removeAttribute("value");
      else progress.value = fraction;
      listeners.forEach((listener) => listener(message));
    };
    const work = async () => {
      const track = await deps.getInput()?.getPrimaryVideoTrack();
      if (!track) throw new Error("Load a video first.");
      const span = deps.getSpan();
      say("Loading person detection…");
      const detect = await loadDetector(say);
      controller.signal.throwIfAborted();
      const started = performance.now();
      const found = await analyzePeople(track, {
        ...span,
        detect,
        signal: controller.signal,
        onProgress: (f) => say(`Finding people… ${Math.round(f * 100)}%`, f),
      });
      const w = deps.getWindow();
      // Where nobody is on screen the box rests where it was before it started moving
      if (w && !path) rest = { x: w.x + w.width / 2, y: w.y + w.height / 2 };
      analysis = found;
      const people = found.shots.reduce((sum, s) => sum + s.tracks.length, 0);
      logger.log(
        `🧍 Follow a person: ${found.shots.length} shot(s), ${people} person track(s) in ${((performance.now() - started) / 1000).toFixed(1)} s.`,
      );
    };
    setBusy(true);
    const mine = (running = { controller, listeners, promise: Promise.resolve() });
    mine.promise = work().finally(() => {
      if (running !== mine) return; // reset() already moved on to another video
      running = null;
      setBusy(false);
      replan();
    });
    return mine.promise;
  }

  /** Runs analyze() from the panel, reporting problems in its status line. */
  async function find() {
    if (!hasRoom()) return describe();
    try {
      await analyze();
    } catch (error: any) {
      if (error?.name === "AbortError") status.textContent = "Canceled.";
      else {
        logger.error("Finding people failed:", error);
        status.textContent = `Finding people failed: ${error?.message ?? error}`;
      }
    }
  }

  /** From the player's current time on (until the next pin or cut), aim at this point. */
  function pin(x: number, y: number) {
    const time = media.currentTime;
    pins = pins.filter((p) => Math.abs(p.time - time) > SAME_MOMENT);
    pins.push({ time, x, y });
    replan();
  }

  enable.addEventListener("change", replan);
  motions.forEach((r) => r.addEventListener("change", replan));
  findBtn.addEventListener("click", () => void find());
  cancelBtn.addEventListener("click", () => running?.controller.abort());

  nextBtn.addEventListener("click", () => {
    const shot = analysis && shotAt(analysis, media.currentTime);
    if (!shot) return;
    const people = peopleAt(shot, media.currentTime);
    // Whoever the box is on now: the choice in force here (a shot's first one also covers
    // the time before it), or the main person
    const choices = pins.filter((p) => shotAt(analysis!, p.time) === shot).sort((a, b) => a.time - b.time);
    const choice = choices.filter((p) => p.time <= media.currentTime + SAME_MOMENT).pop() ?? choices[0];
    const followed = choice ? personAtPin(shot, choice) : people[0]?.track;
    const index = people.findIndex((p) => p.track === followed);
    if (people.length < 2 && index >= 0) {
      status.textContent = "Nobody else is on screen at this moment. Move the playhead and try again.";
      return;
    }
    if (!people.length) {
      status.textContent = "Nobody is on screen at this moment. Move the playhead and try again.";
      return;
    }
    const n = (index + 1) % people.length;
    const { box } = people[n];
    pin(box.x + box.width / 2, box.y + box.height / 2);
    status.textContent = `Now following person ${n + 1} of ${people.length} on screen from here on.`;
  });

  return {
    windowResized: replan,
    windowMoved() {
      const w = deps.getWindow();
      if (path && w) pin(w.x + w.width / 2, w.y + w.height / 2);
    },
    async prepare(onStatus, signal) {
      if (!enable.checked || !hasRoom()) return null;
      const span = deps.getSpan();
      if (running || !covers(span)) {
        const work = analyze();
        const mine = running;
        const abort = () => mine?.controller.abort();
        mine?.listeners.add(onStatus);
        signal.addEventListener("abort", abort);
        try {
          await work;
          // A search that was already under way may have been for another part of the video
          if (!covers(span)) await analyze();
        } finally {
          signal.removeEventListener("abort", abort);
        }
        signal.throwIfAborted();
      }
      return path;
    },
    start() {
      enable.checked = true;
      replan();
      if (!covers(deps.getSpan())) void find();
    },
    stop() {
      enable.checked = false;
      running?.controller.abort();
      replan();
    },
    reset() {
      running?.controller.abort();
      running = null;
      setBusy(false);
      analysis = null;
      pins = [];
      replan();
    },
  };
}

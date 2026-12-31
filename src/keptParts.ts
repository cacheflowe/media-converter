// The parts of the open video that Scene Detection or Edit by Transcript kept.
// Playback skips what was cut, and every export follows it. Cutting by hand
// happens on the timeline (src/timelineWorkflow.ts), which can take these over.
import { formatDuration } from "./shared";
import type { ToolkitRoot } from "./toolkitCore";
import { mergeRanges, type TrimRange } from "./trimController";
import { uiIcon } from "./uiKit";

/** Shortest part, in seconds. */
const MIN_PART = 0.05;

export function createKeptParts(opts: { root: ToolkitRoot; media: HTMLMediaElement; onChange: () => void }) {
  const { root, media } = opts;
  const get = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  const block = get<HTMLElement>("kept-parts");
  const enable = get<HTMLInputElement>("kept-enable");
  const summary = get<HTMLElement>("kept-summary");
  const playButton = get<HTMLButtonElement>("kept-play");
  const separateRow = get<HTMLElement>("kept-separate-row");
  const separate = get<HTMLInputElement>("kept-separate");
  let duration = 0;
  let parts: TrimRange[] = [];

  const isOn = () => parts.length > 0 && enable.checked;

  function render() {
    block.hidden = !parts.length;
    const kept = parts.reduce((sum, { start, end }) => sum + end - start, 0);
    summary.textContent = `${parts.length === 1 ? "1 part" : `${parts.length} parts`} kept: ${formatDuration(kept)} of ${formatDuration(duration)}.`;
    separateRow.hidden = parts.length < 2;
    renderPlay();
  }

  function renderPlay() {
    playButton.innerHTML = media.paused ? `${uiIcon("play")}Play the result` : `${uiIcon("pause")}Pause`;
  }

  function set(ranges: TrimRange[]) {
    const next = mergeRanges(ranges)
      .map((range) => ({ ...range, start: Math.max(0, range.start), end: Math.min(duration, range.end) }))
      .filter(({ start, end }) => end - start >= MIN_PART);
    if (!next.length) return;
    parts = next;
    enable.checked = true;
    media.pause();
    media.currentTime = parts[0].start;
    render();
    opts.onChange();
  }

  /** Back to the whole video. */
  function clear() {
    if (!parts.length) return;
    parts = [];
    enable.checked = false;
    render();
    opts.onChange();
  }

  enable.addEventListener("change", opts.onChange);
  playButton.addEventListener("click", () => {
    if (media.paused) void media.play().catch(() => {});
    else media.pause();
  });

  /** While playing, jumps over what was cut, and stops at the end of the last part. */
  function follow() {
    if (!isOn() || media.paused) return;
    const time = media.currentTime;
    if (parts.some(({ start, end }) => time >= start && time < end)) return;
    // Between parts the player may land just before the start it was sent to
    const next = parts.find(({ start }) => start > time);
    if (next) {
      if (next.start - time > 0.01) media.currentTime = next.start;
    } else {
      media.pause();
      media.currentTime = parts[0].start;
    }
  }
  let frame = 0;
  const tick = () => {
    follow();
    frame = media.paused ? 0 : requestAnimationFrame(tick);
  };
  media.addEventListener("play", () => {
    const last = parts.at(-1);
    if (isOn() && media.currentTime >= last!.end - 1e-3) media.currentTime = parts[0].start;
    if (!frame) frame = requestAnimationFrame(tick);
    renderPlay();
  });
  media.addEventListener("pause", renderPlay);
  media.addEventListener("timeupdate", follow); // also in a background tab
  media.addEventListener("ended", () => {
    if (isOn()) media.currentTime = parts[0].start;
  });

  return {
    /** A new video: nothing is cut. */
    reset(length: number) {
      duration = length;
      parts = [];
      enable.checked = separate.checked = false;
      render();
    },
    set,
    clear,
    /** The kept parts in time order, or null for the whole video. */
    getRanges: (): TrimRange[] | null => (isOn() ? parts.map((part) => ({ ...part })) : null),
    /** Export each part as its own file. */
    isSeparate: () => isOn() && parts.length > 1 && separate.checked,
  };
}

export type KeptParts = ReturnType<typeof createKeptParts>;

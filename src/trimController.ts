// Trim editor shared by the video and audio workspaces, built on the shared
// timeline component (src/uiTimeline.ts): filmstrip / waveform track, draggable
// start/end handles and range body, playhead scrubbing, time fields for exact
// entry, frame stepping, and "set to playhead" buttons.
//
// Optionally supports multiple sections: pass `sectionList` + `addSectionButton`
// and the handles edit the active section while the others show as selectable
// ranges. Exported sections are concatenated in chronological order.
import {
  bindTimeField,
  createTimeline,
  formatTimecode,
  type Timeline,
} from "./uiTimeline";
import { uiIcon } from "./uiKit";

export interface TrimRange {
  start: number;
  end: number;
  /** Optional name for the section, added to its exported file name. */
  label?: string;
}

/**
 * A section label as a file-name suffix: characters file systems reject are
 * dropped and whitespace becomes "-" ("Intro shot" → "Intro-shot"). Empty when
 * there is nothing left.
 */
export function sectionFileLabel(label: string | undefined): string {
  return (label ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/^\.+/, "")
    .slice(0, 60);
}

export interface TrimControllerOptions {
  media: HTMLMediaElement;
  enable: HTMLInputElement;
  /** Element the timeline and its controls are built into (its id prefixes the field ids). */
  host: HTMLElement;
  /** Accessible name for the timeline. Default "Trim". */
  label?: string;
  /** Multi-section UI (optional): list of sections, add button, total-duration label. */
  sectionList?: HTMLElement;
  addSectionButton?: HTMLButtonElement;
  totalLabel?: HTMLElement;
  /** Adds a download button to each section row (e.g. export that section on its own). */
  onExportSection?: (range: TrimRange, index: number) => void;
  /** One step (seconds) for keys, frame buttons and fine drags (e.g. one video frame). Default 0.01. */
  fineSecondsPerPixel?: () => number;
  /** Fired when the enable state or the selected range changes. */
  onChange?: () => void;
}

export interface TrimController {
  /** Set the media duration; resets to a single full-clip section. */
  setDuration(duration: number): void;
  isEnabled(): boolean;
  /** The active section's range, or null when trimming is disabled. */
  getRange(): TrimRange | null;
  /** All sections, sorted and with overlaps merged (touching ones stay separate), or null when trimming is disabled. */
  getRanges(): TrimRange[] | null;
  /** Turns trimming on with these sections (merged where they overlap), e.g. scenes to keep, one section each. */
  setRanges(ranges: TrimRange[]): void;
  /** The timeline, e.g. to set a filmstrip or waveform background. */
  timeline: Timeline;
}

const MIN_LEN = 0.05;

/**
 * Sort ranges by start and merge any that overlap. Ranges that only touch stay
 * separate sections (back-to-back scenes keep their own boundaries to adjust).
 */
export function mergeRanges(ranges: TrimRange[]): TrimRange[] {
  const sorted = ranges
    .map((r) => ({ ...r }))
    .sort((a, b) => a.start - b.start);
  const merged: TrimRange[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r.start < last.end - 1e-6) {
      last.end = Math.max(last.end, r.end);
      last.label ||= r.label;
    } else merged.push(r);
  }
  return merged;
}

export function createTrimController(
  opts: TrimControllerOptions,
): TrimController {
  const { media, enable, host, onChange } = opts;
  const { sectionList, addSectionButton, totalLabel } = opts;
  const step = () => opts.fineSecondsPerPixel?.() ?? 0.01;
  let duration = 0;
  let isDragging = false;

  // Scrubbing: iOS drops or cancels a seek when another arrives before it
  // finishes, so a fast drag leaves the video frozen. Keep one seek in flight and
  // always follow it with the latest requested time. While dragging, fastSeek
  // (nearest keyframe) is far quicker where available; the drag's end does one
  // exact seek.
  let pendingScrub: number | null = null;
  function flushScrub() {
    if (pendingScrub === null) return;
    const t = pendingScrub;
    pendingScrub = null;
    if (isDragging && typeof media.fastSeek === "function") media.fastSeek(t);
    else media.currentTime = t;
  }
  function scrubTo(t: number) {
    pendingScrub = t;
    if (!media.seeking) flushScrub();
  }
  media.addEventListener("seeked", flushScrub);

  let sections: TrimRange[] = [{ start: 0, end: 0 }];
  let active = sections[0];
  const chronological = () => [...sections].sort((a, b) => a.start - b.start);

  // Playback: "section" plays one section and stops back at its start (the
  // player's own play button does this from inside a section); "all" previews
  // the edit, playing every section in order and skipping the gaps.
  let playMode: "section" | "all" | null = null;
  let playing: TrimRange | null = null;
  const sectionAt = (t: number) =>
    (active.start <= t && t < active.end - 1e-3 ? active : null) ??
    chronological().find((s) => s.start <= t && t < s.end - 1e-3) ??
    null;

  // --- Timeline ---
  const timeline = createTimeline({
    label: opts.label ?? "Trim",
    minLength: MIN_LEN,
    fineStep: step,
    onInput: (state) => applyTimeline(state.ranges[state.active]),
    onChange: (state) => applyTimeline(state.ranges[state.active]),
    onSelect: (index) => selectSection(sections[index]),
    onSeek: (t, final) => {
      if (final) {
        isDragging = false;
        pendingScrub = null;
        media.currentTime = t;
      } else {
        isDragging = true;
        media.pause();
        scrubTo(t);
      }
      renderPlayhead(t);
    },
  });

  // --- Controls row: start field + set, frame stepping + playhead, set + end field ---
  const prefix = host.id || "trim";
  const field = (edge: "start" | "end") => {
    const input = document.createElement("input");
    input.type = "text";
    input.id = `${prefix}-${edge}`;
    input.setAttribute(
      "aria-label",
      edge === "start" ? "Start time" : "End time",
    );
    return input;
  };
  const iconButton = (
    icon: Parameters<typeof uiIcon>[0],
    label: string,
    onClick: () => void,
    text = "",
  ) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "secondary outline ui-btn-sm";
    b.innerHTML = `${uiIcon(icon)}${text}`;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", onClick);
    return b;
  };
  const startInput = field("start");
  const endInput = field("end");
  const playheadLabel = document.createElement("span");
  playheadLabel.className = "time-val";
  playheadLabel.title = "Player position";

  const group = (className: string, ...children: (HTMLElement | string)[]) => {
    const div = document.createElement("div");
    div.className = className;
    div.append(...children);
    return div;
  };
  const labelled = (text: string, input: HTMLInputElement) => {
    const label = document.createElement("label");
    label.className = "ui-time-label";
    label.htmlFor = input.id;
    label.append(text, input);
    return label;
  };
  const controls = group(
    "ui-timeline-controls",
    group(
      "ui-timeline-controls-row",
      group(
        "ui-timeline-edge",
        labelled("Start", startInput),
        iconButton("mark-in", "Set start to the playhead", () =>
          setEdgeAtPlayhead("start"),
        ),
      ),
      group(
        "ui-timeline-transport",
        iconButton("frame-prev", "Back one step", () => stepBy(-1)),
        playheadLabel,
        iconButton("frame-next", "Forward one step", () => stepBy(1)),
        iconButton("zoom-out", "Zoom out", () => timeline.zoomBy(2, media.currentTime)),
        iconButton("zoom-in", "Zoom in around the playhead", () => timeline.zoomBy(0.5, media.currentTime)),
      ),
      group(
        "ui-timeline-edge ui-timeline-edge--end",
        iconButton("mark-out", "Set end to the playhead", () =>
          setEdgeAtPlayhead("end"),
        ),
        labelled("End", endInput),
      ),
    ),
  );
  host.append(timeline.element, controls);

  const showStart = bindTimeField(startInput, {
    step,
    onCommit: (t) => setEdge("start", t),
  });
  const showEnd = bindTimeField(endInput, {
    step,
    onCommit: (t) => setEdge("end", t),
  });

  function setEdge(edge: "start" | "end", t: number) {
    if (!duration) return;
    let { start, end } = active;
    if (edge === "start") start = Math.max(0, Math.min(t, end - MIN_LEN));
    else end = Math.min(duration, Math.max(t, start + MIN_LEN));
    active.start = start;
    active.end = end;
    media.pause();
    media.currentTime = edge === "start" ? start : end;
    render();
  }

  function setEdgeAtPlayhead(edge: "start" | "end") {
    setEdge(edge, media.currentTime);
  }

  function stepBy(dir: number) {
    if (!duration) return;
    media.pause();
    const t = Math.max(0, Math.min(duration, media.currentTime + dir * step()));
    media.currentTime = t;
    renderPlayhead(t);
  }

  function applyTimeline(range: TrimRange | undefined) {
    if (!range) return;
    active.start = range.start;
    active.end = range.end;
    renderFields();
    renderList();
    renderTransport();
    onChange?.();
  }

  // --- Rendering ---
  function renderFields() {
    showStart(active.start);
    showEnd(active.end);
  }

  function renderList() {
    if (!sectionList) return;
    // Rows are rebuilt (drags, playback); keep typing in a label field going
    const focused = (sectionList.getRootNode() as Document | ShadowRoot).activeElement as HTMLInputElement | null;
    const typing =
      focused?.classList.contains("trim-section-label") && sectionList.contains(focused)
        ? { index: Number(focused.dataset.index), from: focused.selectionStart, to: focused.selectionEnd }
        : null;
    sectionList.innerHTML = "";
    chronological().forEach((s, i) => {
      const row = document.createElement("li");
      row.className = "ui-list-row trim-section-row" + (s === active ? " is-active" : "");

      const pick = document.createElement("button");
      pick.type = "button";
      pick.className = "ui-list-main trim-section-pick";
      pick.textContent = `${i + 1}. ${formatTimecode(s.start)} – ${formatTimecode(s.end)} (${(s.end - s.start).toFixed(2)}s)`;
      pick.setAttribute("aria-current", String(s === active));
      pick.addEventListener("click", () => selectSection(s));

      const name = document.createElement("input");
      name.type = "text";
      name.className = "ui-input-sm trim-section-label";
      name.dataset.index = String(i);
      name.placeholder = "Label";
      name.maxLength = 60;
      name.value = s.label ?? "";
      name.title = "Label for this section: added to its file name when exported on its own";
      name.setAttribute("aria-label", `Label for section ${i + 1} (added to its file name)`);
      name.addEventListener("input", () => {
        s.label = name.value || undefined;
      });
      if (typing?.index === i) queueMicrotask(() => {
        name.focus();
        name.setSelectionRange(typing.from, typing.to);
      });

      const actions = document.createElement("div");
      actions.className = "ui-list-actions";
      if (opts.onExportSection) {
        const exportOne = document.createElement("button");
        exportOne.type = "button";
        exportOne.className = "secondary outline ui-btn-sm trim-section-export";
        exportOne.innerHTML = uiIcon("download");
        exportOne.title = "Export this section on its own";
        exportOne.setAttribute("aria-label", `Export section ${i + 1} on its own`);
        exportOne.addEventListener("click", () => opts.onExportSection!({ start: s.start, end: s.end, label: s.label }, i));
        actions.append(exportOne);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary outline ui-btn-sm trim-section-remove";
      remove.innerHTML = uiIcon("close");
      remove.title = "Remove section";
      remove.setAttribute("aria-label", `Remove section ${i + 1}`);
      remove.disabled = sections.length <= 1;
      remove.addEventListener("click", () => removeSection(s));

      actions.append(remove);
      row.append(pick, name, actions);
      sectionList.append(row);
    });
    if (totalLabel) {
      const total = mergeRanges(sections).reduce(
        (sum, r) => sum + (r.end - r.start),
        0,
      );
      totalLabel.textContent = `${total.toFixed(2)}s`;
    }
  }

  /** Full refresh after the sections or the active one changed outside a timeline drag. */
  function render() {
    timeline.setRanges(sections, sections.indexOf(active));
    renderFields();
    renderList();
    renderTransport();
    onChange?.();
  }

  function renderPlayhead(t = media.currentTime) {
    playheadLabel.textContent = formatTimecode(t);
    timeline.setPlayhead(t);
    revealTime(t);
  }

  /** When zoomed in, page the view so `t` stays visible (playback, frame steps, seeks). */
  function revealTime(t: number) {
    const { start, end } = timeline.getView();
    if (!duration || (t >= start && t <= end)) return;
    const length = end - start;
    timeline.setView(t - length * 0.1, t + length * 0.9);
  }

  function selectSection(s: TrimRange) {
    active = s;
    render();
    revealTime(s.start);
    media.pause();
    media.currentTime = s.start;
  }

  /** Highlights the section playback is in, without seeking. */
  function followSection(s: TrimRange | null) {
    if (!s || s === active) return;
    active = s;
    render();
  }

  /** Plays the active section from its start (or from the playhead inside it); stops at its end. */
  function playSection() {
    if (!duration || !enable.checked) return;
    const t = media.currentTime;
    if (!(t >= active.start && t < active.end - 1e-3)) media.currentTime = active.start;
    playMode = "section";
    playing = active;
    renderTransport();
    void media.play().catch(() => {});
  }

  /** Plays every section in order from the playhead (or from the first one). */
  function playAll() {
    if (!duration || !enable.checked) return;
    const ranges = mergeRanges(sections);
    const t = media.currentTime;
    const last = ranges[ranges.length - 1];
    if (!ranges.some((r) => t >= r.start && t < r.end - 1e-3)) {
      media.currentTime = (t >= last.end - 1e-3 ? ranges[0] : ranges.find((r) => r.start > t) ?? ranges[0]).start;
    }
    playMode = "all";
    playing = null;
    renderTransport();
    void media.play().catch(() => {});
  }

  // --- Section transport (under the timeline controls) ---
  const transport = sectionList ? document.createElement("div") : null;
  const transportLabel = document.createElement("span");
  transportLabel.className = "trim-transport-label";
  const toStartButton = iconButton("restart", "Go to the start of the section", () => {
    media.pause();
    revealTime(active.start);
    media.currentTime = active.start;
  }, "Start");
  const playSectionButton = iconButton("play", "Play this section", () =>
    !media.paused && playMode === "section" ? media.pause() : playSection(), "Play section");
  const playAllButton = iconButton("play", "Play all sections in order", () =>
    !media.paused && playMode === "all" ? media.pause() : playAll(), "Play all");
  if (transport && sectionList) {
    transport.className = "ui-toolbar ui-toolbar--compact trim-transport";
    transport.append(transportLabel, toStartButton, playSectionButton, playAllButton);
    controls.after(transport); // right under the timeline and its Start / End row
  }
  function setPlayButton(b: HTMLButtonElement, on: boolean, text: string, label: string) {
    b.innerHTML = `${uiIcon(on ? "pause" : "play")}${on ? "Pause" : text}`;
    b.title = on ? "Pause" : label;
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String(on));
  }
  function renderTransport() {
    if (!transport) return;
    const order = chronological();
    transportLabel.textContent = `Section ${order.indexOf(active) + 1} of ${order.length}`;
    const isPlaying = !media.paused;
    setPlayButton(playSectionButton, isPlaying && playMode === "section", "Play section", "Play this section");
    setPlayButton(playAllButton, isPlaying && playMode === "all", "Play all", "Play all sections in order");
  }

  function removeSection(s: TrimRange) {
    if (sections.length <= 1) return;
    sections = sections.filter((x) => x !== s);
    if (active === s) active = chronological()[0];
    render();
  }

  // New section, never overlapping another: it starts at the playhead when
  // that is in a gap, else at the next gap after it, and runs for ~10% of the
  // clip (up to the next section). With no room after the playhead, the
  // section under it splits there (at its middle when the playhead is at an
  // edge), so one section covering the whole clip becomes two.
  function newSection(t: number): TrimRange | null {
    const order = chronological();
    const gaps: TrimRange[] = [];
    let cursor = 0;
    for (const s of order) {
      if (s.start - cursor >= MIN_LEN) gaps.push({ start: cursor, end: s.start });
      cursor = Math.max(cursor, s.end);
    }
    if (duration - cursor >= MIN_LEN) gaps.push({ start: cursor, end: duration });
    const length = Math.max(1, duration * 0.1);
    const fill = (gap: TrimRange, start: number) => ({ start, end: Math.min(gap.end, start + length) });

    const inGap = gaps.find((g) => t >= g.start && t <= g.end - MIN_LEN);
    if (inGap) return fill(inGap, t);
    const later = gaps.find((g) => g.start >= t);
    if (later) return fill(later, later.start);

    const under = sectionAt(t) ?? active;
    if (under.end - under.start >= 2 * MIN_LEN) {
      const cut =
        t - under.start >= MIN_LEN && under.end - t >= MIN_LEN ? t : (under.start + under.end) / 2;
      const tail = { start: cut, end: under.end };
      under.end = cut;
      return tail;
    }
    return gaps[0] ? fill(gaps[0], gaps[0].start) : null;
  }

  addSectionButton?.addEventListener("click", () => {
    if (!duration) return;
    const section = newSection(media.currentTime);
    if (!section) return;
    sections.push(section);
    selectSection(section);
  });

  enable.addEventListener("change", () => {
    if (enable.checked) {
      media.pause();
      render();
      media.currentTime = active.start;
    } else {
      onChange?.();
    }
  });

  // Smooth playhead during playback; events cover seeks and pauses
  let raf = 0;
  const tick = () => {
    if (!isDragging) {
      followPlayback();
      renderPlayhead();
    }
    raf = media.paused ? 0 : requestAnimationFrame(tick);
  };
  media.addEventListener("play", () => {
    if (!raf) raf = requestAnimationFrame(tick);
  });
  for (const ev of [
    "seeking",
    "seeked",
    "timeupdate",
    "pause",
    "loadedmetadata",
  ]) {
    media.addEventListener(ev, () => {
      if (!isDragging) renderPlayhead();
    });
  }

  // Playback follows the play mode (see playMode). Only while playing: when
  // paused the playhead may sit anywhere, so the frames just outside a section
  // can be scrubbed to (with the player's own controls too).
  function followPlayback() {
    if (!enable.checked || isDragging || media.paused || !playMode) return;
    const t = media.currentTime;
    if (playMode === "section" && playing) {
      if (t >= playing.start && t < playing.end) return;
      // Ran past the end: stop back at the start. Jumped elsewhere (the
      // player's seek bar): carry on with the section landed in, or stop.
      const landed = t >= playing.end && t < playing.end + 0.5 ? null : sectionAt(t);
      if (landed) {
        playing = landed;
        followSection(landed);
        return;
      }
      const s = playing;
      media.pause();
      media.currentTime = s.start;
      return;
    }
    const ranges = mergeRanges(sections);
    if (ranges.some((r) => t >= r.start && t < r.end)) {
      followSection(sectionAt(t));
      return;
    }
    const next = ranges.find((r) => r.start > t);
    if (next) {
      media.currentTime = next.start;
      followSection(sectionAt(next.start));
    } else {
      media.pause();
      media.currentTime = ranges[0].start;
    }
  }
  media.addEventListener("timeupdate", followPlayback);

  // The player's own play button plays the section the playhead is in (or the
  // next one) and stops at its end; Play all switches to the joined preview.
  media.addEventListener("play", () => {
    if (enable.checked && !playMode) {
      const t = media.currentTime;
      const target =
        sectionAt(t) ?? chronological().find((s) => s.start > t) ?? chronological()[0];
      if (target !== sectionAt(t)) media.currentTime = target.start;
      playMode = "section";
      playing = target;
      followSection(target);
    }
    renderTransport();
  });
  let stopped: { mode: "section" | "all" | null; section: TrimRange | null } = { mode: null, section: null };
  media.addEventListener("pause", () => {
    stopped = { mode: playMode, section: playing };
    playMode = null;
    playing = null;
    renderTransport();
  });
  // A section that ends with the media: the player stops on its own, so rewind
  // here the way followPlayback does.
  media.addEventListener("ended", () => {
    if (!enable.checked || !duration) return;
    media.currentTime =
      stopped.mode === "section" && stopped.section && sections.includes(stopped.section)
        ? stopped.section.start
        : mergeRanges(sections)[0].start;
  });

  return {
    timeline,
    setDuration(d: number) {
      duration = d;
      sections = [{ start: 0, end: d }];
      active = sections[0];
      timeline.setDuration(d);
      render();
      renderPlayhead();
    },
    isEnabled: () => enable.checked,
    getRange: () =>
      enable.checked ? { start: active.start, end: active.end, label: active.label } : null,
    getRanges: () => (enable.checked ? mergeRanges(sections) : null),
    setRanges(ranges: TrimRange[]) {
      if (!duration) return;
      const clamped = mergeRanges(ranges)
        .map((r) => ({
          start: Math.max(0, r.start),
          end: Math.min(duration, r.end),
          label: r.label,
        }))
        .filter((r) => r.end - r.start >= MIN_LEN);
      if (!clamped.length) return;
      sections = clamped;
      active = sections[0];
      enable.checked = true;
      media.pause();
      media.currentTime = active.start;
      render();
    },
  };
}

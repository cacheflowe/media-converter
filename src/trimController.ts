// Reusable dual-handle trim controller. Drives two overlapping range inputs, a
// selection bar, value labels, and scrubs/clamps a media element. Shared by the
// video and audio workspaces.
//
// Optionally supports multiple sections: pass `sectionList` + `addSectionButton`
// and the handles edit the active section while the others show as ghost bars.
// Exported sections are concatenated in chronological order.

export interface TrimRange {
  start: number;
  end: number;
}

export interface TrimControllerOptions {
  media: HTMLMediaElement;
  enable: HTMLInputElement;
  controlsGroup: HTMLElement;
  startInput: HTMLInputElement;
  endInput: HTMLInputElement;
  startLabel: HTMLElement;
  endLabel: HTMLElement;
  selectionBar: HTMLElement;
  /** Multi-section UI (optional): list of sections, add button, total-duration label. */
  sectionList?: HTMLElement;
  addSectionButton?: HTMLButtonElement;
  totalLabel?: HTMLElement;
  /** Seconds per pixel while Shift is held during a handle drag (e.g. one video frame). Default 0.01. */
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
  /** All sections, sorted and with overlaps merged, or null when trimming is disabled. */
  getRanges(): TrimRange[] | null;
}

const MIN_LEN = 0.05;

/** Sort ranges by start and merge any that overlap or touch. */
export function mergeRanges(ranges: TrimRange[]): TrimRange[] {
  const sorted = ranges.map((r) => ({ ...r })).sort((a, b) => a.start - b.start);
  const merged: TrimRange[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push(r);
  }
  return merged;
}

export function createTrimController(opts: TrimControllerOptions): TrimController {
  const { media, enable, controlsGroup, startInput, endInput, startLabel, endLabel, selectionBar, onChange } = opts;
  const { sectionList, addSectionButton, totalLabel } = opts;
  let duration = 0;
  let isDragging = false;

  // Scrubbing: iOS drops or cancels a seek when another arrives before it
  // finishes, so a fast drag leaves the video frozen. Keep one seek in flight and
  // always follow it with the latest requested time. While dragging, fastSeek
  // (nearest keyframe) is far quicker where available; the drag's end does one
  // exact seek.
  let pendingScrub: number | null = null;
  let lastScrub = 0;
  function flushScrub() {
    if (pendingScrub === null) return;
    const t = pendingScrub;
    pendingScrub = null;
    if (isDragging && typeof media.fastSeek === "function") media.fastSeek(t);
    else media.currentTime = t;
  }
  function scrubTo(t: number) {
    lastScrub = t;
    pendingScrub = t;
    if (!media.seeking) flushScrub();
  }
  media.addEventListener("seeked", flushScrub);

  let sections: TrimRange[] = [{ start: 0, end: 0 }];
  let active = sections[0];
  const ghostBars: HTMLElement[] = [];
  const visualizer = selectionBar.parentElement!;

  const chronological = () => [...sections].sort((a, b) => a.start - b.start);

  function renderGhosts() {
    ghostBars.forEach((g) => g.remove());
    ghostBars.length = 0;
    if (!duration) return;
    for (const s of sections) {
      if (s === active) continue;
      const g = document.createElement("div");
      g.className = "trim-ghost";
      g.style.left = `${(s.start / duration) * 100}%`;
      g.style.width = `${((s.end - s.start) / duration) * 100}%`;
      visualizer.insertBefore(g, selectionBar);
      ghostBars.push(g);
    }
  }

  function renderList() {
    if (!sectionList) return;
    sectionList.innerHTML = "";
    chronological().forEach((s, i) => {
      const row = document.createElement("li");
      row.className = "trim-section-row" + (s === active ? " active" : "");

      const pick = document.createElement("button");
      pick.type = "button";
      pick.className = "trim-section-pick";
      pick.textContent = `${i + 1}. ${s.start.toFixed(2)}s – ${s.end.toFixed(2)}s (${(s.end - s.start).toFixed(2)}s)`;
      pick.addEventListener("click", () => selectSection(s));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "trim-section-remove";
      remove.textContent = "✕";
      remove.title = "Remove section";
      remove.disabled = sections.length <= 1;
      remove.addEventListener("click", () => removeSection(s));

      row.append(pick, remove);
      sectionList.append(row);
    });
    if (totalLabel) {
      const total = mergeRanges(sections).reduce((sum, r) => sum + (r.end - r.start), 0);
      totalLabel.textContent = `${total.toFixed(2)}s`;
    }
  }

  function updateVisuals(startVal: number, endVal: number) {
    startLabel.textContent = `${startVal.toFixed(2)}s`;
    endLabel.textContent = `${endVal.toFixed(2)}s`;
    if (duration) {
      selectionBar.style.left = `${(startVal / duration) * 100}%`;
      selectionBar.style.width = `${((endVal - startVal) / duration) * 100}%`;
    }
    active.start = startVal;
    active.end = endVal;
    renderGhosts();
    renderList();
    onChange?.();
  }

  // Load the active section into the handles
  function syncInputs() {
    startInput.value = String(active.start);
    endInput.value = String(active.end);
    updateVisuals(active.start, active.end);
  }

  function selectSection(s: TrimRange) {
    active = s;
    syncInputs();
    media.pause();
    media.currentTime = s.start;
  }

  function removeSection(s: TrimRange) {
    if (sections.length <= 1) return;
    sections = sections.filter((x) => x !== s);
    if (active === s) active = chronological()[0];
    syncInputs();
  }

  // New section starts at the playhead (or after the section it lands in) and
  // runs for ~10% of the clip; the handles then fine-tune it.
  addSectionButton?.addEventListener("click", () => {
    if (!duration) return;
    let start = media.currentTime;
    for (const s of chronological()) {
      if (start >= s.start && start < s.end) start = s.end;
    }
    if (start > duration - MIN_LEN) start = 0;
    const end = Math.min(duration, start + Math.max(1, duration * 0.1));
    const section = { start, end };
    sections.push(section);
    selectSection(section);
  });

  enable.addEventListener("change", () => {
    if (enable.checked) {
      controlsGroup.style.display = "block";
      media.pause();
      const startVal = parseFloat(startInput.value);
      updateVisuals(startVal, parseFloat(endInput.value));
      media.currentTime = startVal;
    } else {
      controlsGroup.style.display = "none";
      onChange?.();
    }
  });

  startInput.addEventListener("input", () => {
    isDragging = true;
    media.pause();
    let startVal = parseFloat(startInput.value);
    const endVal = parseFloat(endInput.value);
    if (startVal >= endVal) {
      startVal = Math.max(0, endVal - MIN_LEN);
      startInput.value = String(startVal);
    }
    startInput.style.zIndex = "3";
    endInput.style.zIndex = "2";
    updateVisuals(startVal, endVal);
    scrubTo(startVal);
  });

  endInput.addEventListener("input", () => {
    isDragging = true;
    media.pause();
    const startVal = parseFloat(startInput.value);
    let endVal = parseFloat(endInput.value);
    if (endVal <= startVal) {
      endVal = Math.min(duration, startVal + MIN_LEN);
      endInput.value = String(endVal);
    }
    startInput.style.zIndex = "2";
    endInput.style.zIndex = "3";
    updateVisuals(startVal, endVal);
    scrubTo(endVal);
  });

  [startInput, endInput].forEach((el) =>
    ["change", "mouseup", "touchend"].forEach((ev) =>
      el.addEventListener(ev, () => {
        if (!isDragging) return;
        isDragging = false;
        // Land exactly on the final handle time (fast seeks only reach keyframes)
        pendingScrub = null;
        media.currentTime = lastScrub;
      }),
    ),
  );

  // Handle drags are tracked manually (instead of the native range drag) so
  // Shift can switch to fine control at any point mid-drag: movement is
  // accumulated as deltas, normally at the slider's own seconds-per-pixel (the
  // handle follows the cursor) and with Shift at `fineSecondsPerPixel`.
  // Only the thumbs take pointer events, so a pointerdown here is a thumb grab.
  // Touch has no Shift key, so dragging down from the thumb ramps the scrub
  // toward fine control: the further down, the finer the horizontal movement.
  // Reaching FINE_DRAG_PX gives the same one-frame-per-pixel rate as Shift.
  const FINE_DRAG_PX = 120;

  /** Seconds per pixel for a drag across `width` px: Shift or dragging down slows it to fine control. */
  function dragRate(e: PointerEvent, startY: number, width: number) {
    const normal = duration / width;
    const fine = opts.fineSecondsPerPixel?.() ?? 0.01;
    // 0 = normal speed, 1 = fine speed; Shift forces fine, dragging down ramps to it
    // Any non-mouse pointer (touch or pen) gets the drag-down ramp
    const dragFineness = e.pointerType !== "mouse" ? Math.min(1, Math.max(0, (e.clientY - startY) / FINE_DRAG_PX)) : 0;
    const fineness = e.shiftKey ? 1 : dragFineness;
    return { perPixel: normal + (fine - normal) * fineness, isFine: fineness > 0.5 };
  }

  [startInput, endInput].forEach((el) => {
    let drag: { pointerId: number; lastX: number; startY: number; value: number } | null = null;

    // iOS runs the native range-thumb drag from touch events, which pointerdown's
    // preventDefault doesn't stop; it would keep snapping the value to the finger
    // and cancel the slowed-down movement. Block it so only our drag math applies.
    for (const type of ["touchstart", "touchmove"] as const) {
      el.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    }

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // suppress the native thumb drag
      el.focus(); // keep arrow-key nudging available
      el.setPointerCapture(e.pointerId);
      drag = { pointerId: e.pointerId, lastX: e.clientX, startY: e.clientY, value: parseFloat(el.value) };
    });

    el.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const width = el.getBoundingClientRect().width;
      if (!width || !duration) return;
      const { perPixel, isFine } = dragRate(e, drag.startY, width);
      // Visible cue on the thumb while fine scrubbing is active
      el.classList.toggle("is-fine", isFine);
      drag.value = Math.max(0, Math.min(duration, drag.value + (e.clientX - drag.lastX) * perPixel));
      drag.lastX = e.clientX;
      el.value = String(drag.value);
      // Reuse the normal input handling (clamping, labels, preview scrub)
      el.dispatchEvent(new Event("input", { bubbles: true }));
      // Follow any clamping applied by that handler (e.g. start can't pass end)
      const applied = parseFloat(el.value);
      if (Math.abs(applied - drag.value) > 0.01) drag.value = applied;
    });

    const endDrag = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      drag = null;
      el.classList.remove("is-fine");
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
  });

  // --- Playhead + scrubbing from the trim bar ---
  // A marker on the bar follows the player. Pressing the bar anywhere but a
  // handle scrubs the player (the handles stay put), with the same fine control
  // as the handles, so the frames around a cut are easy to reach.
  const wrapper = visualizer.parentElement!;
  const playhead = document.createElement("div");
  playhead.className = "trim-playhead";
  wrapper.append(playhead);

  const playheadLabel = document.createElement("span");
  playheadLabel.className = "time-val";
  playheadLabel.title = "Player position";
  const button = (text: string, title: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "secondary outline";
    b.textContent = text;
    b.title = title;
    b.addEventListener("click", onClick);
    return b;
  };
  const stepBy = (dir: number) => {
    if (!duration) return;
    media.pause();
    const t = Math.max(0, Math.min(duration, media.currentTime + dir * (opts.fineSecondsPerPixel?.() ?? 0.01)));
    media.currentTime = t;
    renderPlayhead(t);
  };
  const scrubBar = document.createElement("div");
  scrubBar.className = "trim-scrub-bar";
  scrubBar.append(
    button("⇤ Start here", "Move this section's start to the player position", () => setEdgeAtPlayhead("start")),
    button("◀", "Back one frame", () => stepBy(-1)),
    playheadLabel,
    button("▶", "Forward one frame", () => stepBy(1)),
    button("End here ⇥", "Move this section's end to the player position", () => setEdgeAtPlayhead("end")),
  );
  wrapper.after(scrubBar);

  function setEdgeAtPlayhead(edge: "start" | "end") {
    if (!duration) return;
    media.pause();
    const t = media.currentTime;
    let { start, end } = active;
    if (edge === "start") start = Math.max(0, Math.min(t, end - MIN_LEN));
    else end = Math.min(duration, Math.max(t, start + MIN_LEN));
    startInput.value = String(start);
    endInput.value = String(end);
    updateVisuals(start, end);
  }

  let scrubDrag: { pointerId: number; lastX: number; startY: number; value: number } | null = null;

  function renderPlayhead(t = media.currentTime) {
    playheadLabel.textContent = `${t.toFixed(2)}s`;
    if (duration) playhead.style.left = `${Math.max(0, Math.min(1, t / duration)) * 100}%`;
  }
  // Smooth marker during playback; events cover seeks and pauses
  let raf = 0;
  const tick = () => {
    if (!scrubDrag) renderPlayhead();
    raf = media.paused ? 0 : requestAnimationFrame(tick);
  };
  media.addEventListener("play", () => {
    if (!raf) raf = requestAnimationFrame(tick);
  });
  for (const ev of ["seeking", "seeked", "timeupdate", "pause", "loadedmetadata"]) {
    media.addEventListener(ev, () => {
      if (!scrubDrag) renderPlayhead();
    });
  }

  wrapper.addEventListener("pointerdown", (e) => {
    // The inputs only take pointer events on their thumbs, so those are handle grabs
    if (e.button !== 0 || !duration || e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    wrapper.setPointerCapture(e.pointerId);
    const rect = wrapper.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration;
    scrubDrag = { pointerId: e.pointerId, lastX: e.clientX, startY: e.clientY, value: t };
    isDragging = true;
    media.pause();
    wrapper.classList.add("is-scrubbing");
    renderPlayhead(t);
    scrubTo(t);
  });

  wrapper.addEventListener("pointermove", (e) => {
    if (!scrubDrag || e.pointerId !== scrubDrag.pointerId) return;
    const width = wrapper.getBoundingClientRect().width;
    if (!width) return;
    const { perPixel, isFine } = dragRate(e, scrubDrag.startY, width);
    wrapper.classList.toggle("is-fine", isFine);
    scrubDrag.value = Math.max(0, Math.min(duration, scrubDrag.value + (e.clientX - scrubDrag.lastX) * perPixel));
    scrubDrag.lastX = e.clientX;
    renderPlayhead(scrubDrag.value);
    scrubTo(scrubDrag.value);
  });

  const endScrub = (e: PointerEvent) => {
    if (!scrubDrag || e.pointerId !== scrubDrag.pointerId) return;
    scrubDrag = null;
    isDragging = false;
    wrapper.classList.remove("is-scrubbing", "is-fine");
    // Land exactly on the final time (fast seeks only reach keyframes)
    pendingScrub = null;
    media.currentTime = lastScrub;
  };
  wrapper.addEventListener("pointerup", endScrub);
  wrapper.addEventListener("pointercancel", endScrub);

  // Playback previews the edit: play each section in order, skipping the gaps,
  // then stop back at the first section.
  // Only while playing: when paused the playhead may sit anywhere, so the frames
  // just outside a section can be scrubbed to (with the player's own controls too).
  media.addEventListener("timeupdate", () => {
    if (!enable.checked || isDragging || media.paused) return;
    const ranges = mergeRanges(sections);
    const t = media.currentTime;
    if (ranges.some((r) => t >= r.start && t < r.end)) return;
    const next = ranges.find((r) => r.start > t);
    if (next) {
      media.currentTime = next.start;
    } else {
      media.pause();
      media.currentTime = ranges[0].start;
    }
  });

  media.addEventListener("play", () => {
    if (!enable.checked) return;
    const ranges = mergeRanges(sections);
    const t = media.currentTime;
    if (!ranges.some((r) => t >= r.start && t < r.end)) {
      media.currentTime = (ranges.find((r) => r.start > t) ?? ranges[0]).start;
    }
  });

  return {
    setDuration(d: number) {
      duration = d;
      startInput.max = String(d);
      endInput.max = String(d);
      sections = [{ start: 0, end: d }];
      active = sections[0];
      syncInputs();
      renderPlayhead();
    },
    isEnabled: () => enable.checked,
    getRange: () => (enable.checked ? { start: active.start, end: active.end } : null),
    getRanges: () => (enable.checked ? mergeRanges(sections) : null),
  };
}

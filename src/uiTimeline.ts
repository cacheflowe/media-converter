// Shared timeline range editor (`.ui-timeline`, styles in src/ui-kit.css).
//
// A custom track instead of stacked <input type="range"> sliders:
// - background canvas for a filmstrip or waveform (`setBackground`)
// - one or more kept ranges; the active one has start/end handles and a body
//   that can be dragged to move the whole range; others are clickable to select
// - everything outside the ranges is dimmed
// - playhead with a draggable cap; pressing empty track scrubs
// - time ruler, and a time bubble while dragging
// - Shift (or dragging down with touch/pen) slows any drag to a fraction of its speed
// - handles and the playhead are keyboard sliders (arrows = one step, Shift = 1 s,
//   PageUp/PageDown = 10 s, Home/End)
//
// It owns no media: callers react to `onSeek` / `onInput` / `onChange`.

export type TimeRange = { start: number; end: number };

export type TimelineState = { ranges: TimeRange[]; active: number };

/** The visible window of the timeline, in seconds. */
export type TimelineView = { start: number; end: number };

/** Paints the track background for the visible `view` (width/height in CSS px). */
export type TimelinePaint = (ctx: CanvasRenderingContext2D, width: number, height: number, view: TimelineView) => void;

export type TimelineOptions = {
  /** Accessible name, e.g. "Trim". */
  label: string;
  /** Shortest allowed range in seconds. Default 0.05. */
  minLength?: number;
  /** Seconds per keyboard step and per pixel of fine drag (usually one frame). Default 0.01. */
  fineStep?: () => number;
  /** Ranges can be edited (false: playhead and background only). Default true. */
  editable?: boolean;
  /** Show the playhead and let the track scrub. Default true (false when nothing plays along). */
  playhead?: boolean;
  /** With a playhead: let the user move it (false: it only shows progress, e.g. while recording). Default true. */
  scrubbable?: boolean;
  /** Ctrl/⌘ + wheel (or pinch) zooms around the pointer; horizontal wheel pans. Default true. */
  zoomable?: boolean;
  /** The visible window changed (zoom, pan or setView). */
  onViewChange?: (view: TimelineView) => void;
  /** Ranges change while dragging. */
  onInput?: (state: TimelineState) => void;
  /** A drag or key press finished changing the ranges. */
  onChange?: (state: TimelineState) => void;
  /** The user moved the playhead or a handle; `final` is true when the drag ends. */
  onSeek?: (time: number, final: boolean) => void;
  /** An inactive range was clicked. */
  onSelect?: (index: number) => void;
};

export type Timeline = {
  element: HTMLElement;
  setDuration(duration: number): void;
  getDuration(): number;
  setRanges(ranges: TimeRange[], active?: number): void;
  getRanges(): TimeRange[];
  getActive(): number;
  setActive(index: number): void;
  setPlayhead(time: number): void;
  /** Show or hide the ranges and dimming (e.g. while trimming is off). */
  setRangesVisible(visible: boolean): void;
  /** Paints the track background; called again on resize and view changes. Pass null to clear. */
  setBackground(paint: TimelinePaint | null): void;
  /** Shows only `start`–`end` (zoom). Clamped to the duration. */
  setView(start: number, end: number): void;
  getView(): TimelineView;
  /** Zooms by `factor` (< 1 zooms in) around `around` (default: the view's center). */
  zoomBy(factor: number, around?: number): void;
  redrawBackground(): void;
  destroy(): void;
};

// --- Time formatting shared by the timeline and time fields ---

/** 75.5 → "1:15.50"; 3725 → "1:02:05.00". */
export function formatTimecode(seconds: number, decimals = 2): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const scale = 10 ** decimals;
  const total = Math.round(seconds * scale) / scale;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total - h * 3600 - m * 60;
  const sec = s.toFixed(decimals).padStart(decimals ? decimals + 3 : 2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** "1:15.5", "75.5", "1:02:05" → seconds; NaN when it can't be read. */
export function parseTimecode(text: string): number {
  const parts = text.trim().replace(/s$/i, "").split(":");
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d*\.?\d+$|^\d+\.$/.test(p.trim()))) return NaN;
  return parts.reduce((total, part) => total * 60 + parseFloat(part), 0);
}

/** Short ruler label: whole seconds as "0:05", sub-second steps with one decimal. */
function rulerLabel(t: number, step: number) {
  return formatTimecode(t, step < 1 ? 1 : 0);
}

const RULER_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const FINE_DRAG_PX = 120;
/** How much Shift slows a drag (at most; see dragRate). */
const FINE_DRAG_SLOWDOWN = 8;

type Drag =
  | { kind: "start" | "end"; pointerId: number; lastX: number; startY: number; value: number }
  | { kind: "move"; pointerId: number; lastX: number; startY: number; value: number; length: number }
  | { kind: "scrub"; pointerId: number; lastX: number; startY: number; value: number };

export function createTimeline(opts: TimelineOptions): Timeline {
  const minLength = opts.minLength ?? 0.05;
  const editable = opts.editable ?? true;
  const fineStep = () => Math.max(0.001, opts.fineStep?.() ?? 0.01);

  let duration = 0;
  let ranges: TimeRange[] = [];
  let active = 0;
  let playhead = 0;
  let rangesVisible = true;
  let paint: TimelinePaint | null = null;
  let viewStart = 0;
  let viewEnd = 0;
  let drag: Drag | null = null;

  const el = (tag: string, className: string) => {
    const node = document.createElement(tag);
    node.className = className;
    return node;
  };

  const element = el("div", "ui-timeline" + (opts.playhead === false ? " no-playhead" : opts.scrubbable === false ? " no-scrub" : ""));
  const track = el("div", "ui-timeline-track");
  const scrubbable = opts.playhead !== false && opts.scrubbable !== false;
  track.setAttribute("role", "slider");
  track.setAttribute("aria-label", `${opts.label}: playhead`);
  track.tabIndex = 0;
  if (!scrubbable) track.setAttribute("aria-readonly", "true");
  const canvas = el("canvas", "ui-timeline-bg") as HTMLCanvasElement;
  const layer = el("div", "ui-timeline-layer");
  const playheadEl = el("div", "ui-timeline-playhead");
  playheadEl.append(el("span", "ui-timeline-playhead-cap"));
  const bubble = el("div", "ui-timeline-bubble");
  bubble.setAttribute("aria-hidden", "true");
  const ruler = el("div", "ui-timeline-ruler");
  ruler.setAttribute("aria-hidden", "true");
  track.append(canvas, layer, playheadEl, bubble);
  element.append(track, ruler);

  const span = () => viewEnd - viewStart || duration || 1;
  /** Position of `t` in the visible window, 0–1 (unclamped). */
  const frac = (t: number) => (t - viewStart) / span();
  const pct = (t: number) => `${Math.max(0, Math.min(1, frac(t))) * 100}%`;
  const inView = (t: number) => t >= viewStart - 1e-9 && t <= viewEnd + 1e-9;
  /** Left/width styles for a time span clipped to the view, or null when it's off-screen. */
  const place = (node: HTMLElement, start: number, end: number) => {
    const a = Math.max(start, viewStart);
    const b = Math.min(end, viewEnd);
    if (b <= a) return false;
    node.style.left = `${frac(a) * 100}%`;
    node.style.width = `${((b - a) / span()) * 100}%`;
    return true;
  };
  const clamp = (t: number) => Math.max(0, Math.min(duration, t));
  const snapshot = (): TimelineState => ({ ranges: ranges.map((r) => ({ ...r })), active });

  // --- Rendering ---

  function makeHandle(edge: "start" | "end", range: TimeRange) {
    const handle = el("div", `ui-timeline-handle ui-timeline-handle--${edge}`);
    handle.dataset.edge = edge;
    handle.tabIndex = 0;
    handle.setAttribute("role", "slider");
    handle.setAttribute("aria-label", `${opts.label}: ${edge}`);
    handle.setAttribute("aria-valuemin", "0");
    handle.setAttribute("aria-valuemax", String(duration));
    handle.setAttribute("aria-valuenow", String(range[edge]));
    handle.setAttribute("aria-valuetext", formatTimecode(range[edge]));
    return handle;
  }

  function renderRanges() {
    // Keep focus on a handle that is re-created by this render
    const focused = (element.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
    const focusedEdge = focused && layer.contains(focused) ? focused.dataset.edge : undefined;
    layer.innerHTML = "";
    if (!duration || !rangesVisible || !ranges.length) return;

    // Dim the gaps between the (merged) ranges
    const merged = [...ranges].sort((a, b) => a.start - b.start).reduce<TimeRange[]>((out, r) => {
      const last = out[out.length - 1];
      if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
      else out.push({ ...r });
      return out;
    }, []);
    let cursor = 0;
    for (const r of [...merged, { start: duration, end: duration }]) {
      if (r.start > cursor) {
        const dim = el("div", "ui-timeline-dim");
        if (place(dim, cursor, r.start)) layer.append(dim);
      }
      cursor = Math.max(cursor, r.end);
    }

    ranges.forEach((range, i) => {
      const region = el("div", "ui-timeline-region" + (i === active ? " is-active" : ""));
      region.dataset.index = String(i);
      if (!place(region, range.start, range.end)) return;
      // A range cut off by the view shows an open edge there instead of a grip
      region.classList.toggle("is-clipped-start", range.start < viewStart);
      region.classList.toggle("is-clipped-end", range.end > viewEnd);
      if (i === active && editable) {
        if (inView(range.start)) region.append(makeHandle("start", range));
        if (inView(range.end)) region.append(makeHandle("end", range));
        region.title = "Drag to move this range";
      } else if (editable) {
        region.title = "Select this range";
      }
      layer.append(region);
    });

    if (focusedEdge) (layer.querySelector(`.ui-timeline-region.is-active [data-edge="${focusedEdge}"]`) as HTMLElement | null)?.focus();
  }

  function renderPlayhead() {
    playheadEl.style.left = pct(playhead);
    playheadEl.hidden = !inView(playhead);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", String(duration));
    track.setAttribute("aria-valuenow", String(playhead));
    track.setAttribute("aria-valuetext", formatTimecode(playhead));
  }

  function renderRuler() {
    ruler.innerHTML = "";
    const width = track.clientWidth;
    if (!duration || !width) return;
    const step = RULER_STEPS.find((s) => (s / span()) * width >= 64) ?? RULER_STEPS[RULER_STEPS.length - 1];
    const LABEL_PX = 48;
    let previous: HTMLElement | null = null;
    for (let i = Math.ceil(viewStart / step - 1e-6); i * step <= viewEnd + 1e-6; i++) {
      const t = i * step;
      const x = frac(t) * width;
      const tick = el("span", "ui-timeline-tick");
      tick.style.left = pct(t);
      tick.textContent = rulerLabel(t, step);
      // Near the right edge the label hangs left of its tick; drop the one before if they'd collide
      if (x > width - LABEL_PX) {
        tick.classList.add("is-end");
        if (previous && x - parseFloat(previous.dataset.x ?? "0") < LABEL_PX * 2) previous.remove();
      }
      tick.dataset.x = String(x);
      ruler.append(tick);
      previous = tick;
    }
  }

  function redrawBackground() {
    const w = track.clientWidth;
    const h = track.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paint?.(ctx, w, h, { start: viewStart, end: viewEnd });
  }

  const resize = new ResizeObserver(() => {
    renderRuler();
    redrawBackground();
  });
  resize.observe(track);

  function showBubble(t: number | null) {
    if (t === null) {
      element.classList.remove("is-dragging");
      return;
    }
    bubble.textContent = formatTimecode(t);
    bubble.style.left = pct(t);
    element.classList.add("is-dragging");
  }

  // --- Editing ---

  /** Sets one edge of the active range, keeping it at least `minLength` long. Returns the applied time. */
  function setEdge(edge: "start" | "end", t: number) {
    const r = ranges[active];
    if (!r) return t;
    if (edge === "start") r.start = Math.max(0, Math.min(t, r.end - minLength));
    else r.end = Math.min(duration, Math.max(t, r.start + minLength));
    return r[edge];
  }

  function moveActive(start: number, length: number) {
    const r = ranges[active];
    if (!r) return 0;
    r.start = Math.max(0, Math.min(start, duration - length));
    r.end = r.start + length;
    return r.start;
  }

  /**
   * Seconds per pixel: Shift, or dragging down with touch/pen, slows the drag to
   * `FINE_DRAG_SLOWDOWN` times slower than the view's own rate. Never coarser than
   * one `fineStep` per pixel, and on long clips not slower than 1/50 of the view
   * (so it still gets somewhere); always slower than a plain drag.
   */
  function dragRate(e: PointerEvent, startY: number) {
    const width = track.clientWidth || 1;
    const normal = span() / width;
    const fine = Math.min(normal / FINE_DRAG_SLOWDOWN, Math.max(fineStep(), normal / 50));
    const dragFineness = e.pointerType !== "mouse" ? Math.min(1, Math.max(0, (e.clientY - startY) / FINE_DRAG_PX)) : 0;
    const fineness = e.shiftKey ? 1 : dragFineness;
    return { perPixel: normal + (fine - normal) * fineness, isFine: fineness > 0.5 };
  }

  const timeAt = (clientX: number) => {
    const rect = track.getBoundingClientRect();
    return clamp(viewStart + ((clientX - rect.left) / (rect.width || 1)) * span());
  };

  // --- View (zoom / pan) ---
  const minSpan = () => Math.min(duration, Math.max(minLength * 4, fineStep() * 20, 0.2));
  function applyView(start: number, end: number) {
    if (!duration) {
      viewStart = viewEnd = 0;
      return;
    }
    let length = Math.max(minSpan(), Math.min(duration, end - start));
    let a = Math.max(0, Math.min(start, duration - length));
    if (!Number.isFinite(a)) a = 0;
    if (!Number.isFinite(length)) length = duration;
    const changed = a !== viewStart || a + length !== viewEnd;
    viewStart = a;
    viewEnd = a + length;
    element.classList.toggle("is-zoomed", viewEnd - viewStart < duration - 1e-6);
    renderRanges();
    renderPlayhead();
    renderRuler();
    redrawBackground();
    if (changed) opts.onViewChange?.({ start: viewStart, end: viewEnd });
  }
  function zoomBy(factor: number, around = (viewStart + viewEnd) / 2) {
    const length = span() * factor;
    const ratio = (around - viewStart) / span();
    applyView(around - ratio * length, around - ratio * length + length);
  }
  if (opts.zoomable !== false) {
    track.addEventListener(
      "wheel",
      (e) => {
        if (!duration) return;
        const zoomed = viewEnd - viewStart < duration - 1e-6;
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          zoomBy(Math.exp(e.deltaY * 0.0025), timeAt(e.clientX));
        } else if (zoomed && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) {
          e.preventDefault();
          const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (span() / (track.clientWidth || 1));
          applyView(viewStart + delta, viewEnd + delta);
        }
      },
      { passive: false },
    );
  }

  /** Starts a scrub drag at `value` (the pointer, or the playhead when grabbing its cap). */
  function startScrub(e: PointerEvent, value: number) {
    drag = { kind: "scrub", pointerId: e.pointerId, lastX: e.clientX, startY: e.clientY, value };
    track.focus();
    playhead = drag.value;
    renderPlayhead();
    showBubble(drag.value);
    opts.onSeek?.(drag.value, false);
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic or already-released pointer: moves still arrive on the track */
    }
    element.classList.add("is-scrubbing");
  }

  // The ruler scrubs too: with sections covering the track, pressing the track
  // selects or moves them, so the ruler (and the playhead's cap) is where to scrub
  ruler.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !duration || !scrubbable) return;
    e.preventDefault();
    startScrub(e, timeAt(e.clientX));
  });

  track.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !duration) return;
    const target = e.target as HTMLElement;
    if (target.closest(".ui-timeline-playhead-cap")) {
      if (!scrubbable) return;
      e.preventDefault();
      startScrub(e, playhead);
      return;
    }
    const handle = target.closest<HTMLElement>(".ui-timeline-handle");
    const region = target.closest<HTMLElement>(".ui-timeline-region");
    e.preventDefault();
    const base = { pointerId: e.pointerId, lastX: e.clientX, startY: e.clientY };

    if (handle && editable) {
      const edge = handle.dataset.edge as "start" | "end";
      handle.focus();
      drag = { kind: edge, ...base, value: ranges[active][edge] };
      showBubble(drag.value);
      opts.onSeek?.(drag.value, false);
    } else if (region && editable && rangesVisible) {
      const index = Number(region.dataset.index);
      if (index !== active) {
        active = index;
        renderRanges();
        opts.onSelect?.(index);
        return;
      }
      const r = ranges[active];
      drag = { kind: "move", ...base, value: r.start, length: r.end - r.start };
      showBubble(r.start);
      opts.onSeek?.(r.start, false);
    } else {
      if (!scrubbable) return;
      startScrub(e, timeAt(e.clientX));
      return;
    }
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic or already-released pointer: moves still arrive on the track */
    }
    element.classList.add("is-editing");
  });

  track.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { perPixel, isFine } = dragRate(e, drag.startY);
    element.classList.toggle("is-fine", isFine);
    drag.value = clamp(drag.value + (e.clientX - drag.lastX) * perPixel);
    drag.lastX = e.clientX;
    let shown = drag.value;
    if (drag.kind === "start" || drag.kind === "end") {
      shown = setEdge(drag.kind, drag.value);
      renderRanges();
      opts.onInput?.(snapshot());
    } else if (drag.kind === "move") {
      shown = moveActive(drag.value, drag.length);
      renderRanges();
      opts.onInput?.(snapshot());
    } else {
      playhead = drag.value;
      renderPlayhead();
    }
    showBubble(shown);
    opts.onSeek?.(shown, false);
  });

  const endDrag = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const finished = drag;
    drag = null;
    element.classList.remove("is-scrubbing", "is-editing", "is-fine");
    showBubble(null);
    const time =
      finished.kind === "scrub" ? playhead : finished.kind === "move" ? ranges[active].start : ranges[active][finished.kind];
    opts.onSeek?.(time, true);
    if (finished.kind !== "scrub") opts.onChange?.(snapshot());
  };
  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);

  // --- Keyboard ---

  function keyDelta(e: KeyboardEvent, current: number): number | null {
    const big = e.shiftKey ? 1 : fineStep();
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        return current - big;
      case "ArrowRight":
      case "ArrowUp":
        return current + big;
      case "PageDown":
        return current - 10;
      case "PageUp":
        return current + 10;
      case "Home":
        return 0;
      case "End":
        return duration;
      default:
        return null;
    }
  }

  track.addEventListener("keydown", (e) => {
    if (!duration) return;
    const handle = (e.target as HTMLElement).closest<HTMLElement>(".ui-timeline-handle");
    if (handle) {
      const edge = handle.dataset.edge as "start" | "end";
      const next = keyDelta(e, ranges[active][edge]);
      if (next === null) return;
      e.preventDefault();
      const applied = setEdge(edge, clamp(next));
      renderRanges();
      opts.onSeek?.(applied, true);
      opts.onChange?.(snapshot());
      return;
    }
    if (e.target !== track || !scrubbable) return;
    const next = keyDelta(e, playhead);
    if (next === null) return;
    e.preventDefault();
    playhead = clamp(next);
    renderPlayhead();
    opts.onSeek?.(playhead, true);
  });

  return {
    element,
    setDuration(d: number) {
      duration = Math.max(0, d);
      viewStart = viewEnd = 0;
      applyView(0, duration);
    },
    setView: (start: number, end: number) => applyView(start, end),
    getView: () => ({ start: viewStart, end: viewEnd }),
    zoomBy,
    getDuration: () => duration,
    setRanges(next: TimeRange[], nextActive = active) {
      ranges = next.map((r) => ({ ...r }));
      active = Math.max(0, Math.min(ranges.length - 1, nextActive));
      renderRanges();
    },
    getRanges: () => ranges.map((r) => ({ ...r })),
    getActive: () => active,
    setActive(index: number) {
      active = Math.max(0, Math.min(ranges.length - 1, index));
      renderRanges();
    },
    setPlayhead(t: number) {
      if (drag?.kind === "scrub") return;
      playhead = clamp(t);
      renderPlayhead();
    },
    setRangesVisible(visible: boolean) {
      rangesVisible = visible;
      element.classList.toggle("is-ranges-hidden", !visible);
      renderRanges();
    },
    setBackground(next) {
      paint = next;
      element.classList.toggle("has-background", !!next);
      redrawBackground();
    },
    redrawBackground,
    destroy() {
      resize.disconnect();
      element.remove();
    },
  };
}

/**
 * Writes a timeline time into a seconds `<input type="number">` (rounded to ms,
 * never past its `max`) and fires `input`, so the field's own handlers run.
 */
export function setSecondsField(input: HTMLInputElement, seconds: number) {
  const max = input.max === "" ? Infinity : Number(input.max);
  const rounded = Math.round(seconds * 1000) / 1000;
  input.value = String(rounded > max ? max : rounded);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Binds a text input as a time field (`.ui-time-field`): shows m:ss.cc, accepts
 * "1:02.5" or "62.5", Up/Down nudge by `step` (Shift: 1 s), Enter/blur commit.
 * Invalid text reverts. Returns a setter for the displayed value.
 */
export function bindTimeField(
  input: HTMLInputElement,
  opts: { onCommit: (seconds: number) => void; step?: () => number },
): (seconds: number) => void {
  input.classList.add("ui-time-field");
  input.inputMode = "decimal";
  input.autocomplete = "off";
  input.spellcheck = false;
  let value = 0;
  const show = (seconds: number) => {
    value = seconds;
    if (document.activeElement !== input && (input.getRootNode() as Document | ShadowRoot).activeElement !== input) {
      input.value = formatTimecode(seconds);
    }
  };
  const commit = () => {
    // Unchanged text (e.g. the blur after an Enter commit): committing again would
    // re-render the caller and swallow the click that moved focus away.
    if (input.value === formatTimecode(value)) return;
    const parsed = parseTimecode(input.value);
    if (Number.isFinite(parsed)) opts.onCommit(parsed);
    input.value = formatTimecode(value);
  };
  input.addEventListener("change", commit);
  input.addEventListener("blur", () => (input.value = formatTimecode(value)));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const delta = (e.shiftKey ? 1 : (opts.step?.() ?? 0.01)) * (e.key === "ArrowUp" ? 1 : -1);
      opts.onCommit(Math.max(0, value + delta));
      input.value = formatTimecode(value);
    }
  });
  return show;
}

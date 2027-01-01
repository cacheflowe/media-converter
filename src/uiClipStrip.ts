// Clip strip (`.ui-clip-strip`, styles in src/ui-kit.css): clips in a row that
// scroll under a fixed playhead, as in phone video editors.
//
// - scroll (touch, wheel) or drag with the mouse to move through the video
// - tap a clip to go to it; the clip under the playhead is the current one
// - the current clip has grips to trim its start and end (keys: arrows = one
//   step, Shift = 1 s)
// - Shift slows a trim or mouse drag for exact placement (touch: drag a grip
//   down, then sideways)
// - hold a clip, then drag to move it; the row shrinks to thumbnails meanwhile
// - pinch, or Ctrl/⌘ + wheel, zooms
// - setLane() shows timed items under the clips (captions, added audio): tap one
//   to pick it, then drag its grips; where a lane allows it, hold and drag an
//   item to move it
//
// It owns no media and no edit state: callers react to the callbacks and call
// setClips() with the result.
import { dragFineness, fineDragRate } from "./fineDrag";
import type { TimelinePaint } from "./uiTimeline";
import { formatTimecode } from "./uiTimeline";

export type StripClip = {
  id: number;
  label: string;
  /** The part shown, in seconds of the source. */
  start: number;
  end: number;
  /** How far the grips can go, in seconds of the source. */
  min: number;
  max: number;
  /** Shown until `paint` is there. */
  thumbnail?: string;
  /** Paints the source's filmstrip for a span of source seconds. */
  paint?: TimelinePaint | null;
};

/** An item in the lane under the clips, in seconds of the whole strip. */
export type StripBlock = {
  text: string;
  start: number;
  end: number;
  /** How far the grips can go. */
  min: number;
  max: number;
  /** Items that overlap go in different rows. Default 0. */
  row?: number;
  /** The latest start it can be moved to (lanes with `onMove`). */
  moveMax?: number;
  /** An outline drawn behind the text, such as a waveform: a path in a 0..`width` by -1..1 box. */
  wave?: {
    path: string;
    width: number;
    /** The time on the strip that its left end stands for, and the seconds it covers. */
    at: number;
    length: number;
  };
};

/** A lane of items under the clips. */
export type ClipStripLane = {
  /** What an item is, e.g. "Caption". */
  itemLabel: string;
  minLength?: number;
  onSelect: (index: number) => void;
  /** An edge moved to `time` on the strip; `final` when let go. */
  onTrim: (index: number, edge: "start" | "end", time: number, final: boolean) => void;
  onDelete: (index: number) => void;
  /** The item's start moved to `time`; `final` when let go. Leave out for items that can't be moved. */
  onMove?: (index: number, time: number, final: boolean) => void;
};

export type ClipStripOptions = {
  label: string;
  minLength?: number;
  /** Seconds per arrow key press on a grip. Default 1/30. */
  step?: number;
  /** The user is taking over (a press or scroll): stop playback. */
  onGrab?: () => void;
  onScrub: (time: number) => void;
  onSelect: (index: number) => void;
  /** An edge moved to `time` in the clip's source; `final` when let go. */
  onTrim: (index: number, edge: "start" | "end", time: number, final: boolean) => void;
  onMove: (from: number, to: number) => void;
  /** Lanes under the clips by name, from top to bottom. Filled with setLane(). */
  lanes?: Record<string, ClipStripLane>;
};

const TILE = 1024;
const LANE_STEP = 0.05;
const HOLD_MS = 350;
const HOLD_SLOP = 8;
const SMALL = 56;
const SCALE = { min: 4, max: 400, start: 48 };

type Item = {
  clip: StripClip;
  element: HTMLElement;
  button: HTMLButtonElement;
  length: HTMLElement;
  film: HTMLElement;
  grips: Record<"start" | "end", HTMLElement>;
};

export function createClipStrip(opts: ClipStripOptions) {
  const minLength = opts.minLength ?? 0.1;
  const step = opts.step ?? 1 / 30;
  const el = (tag: string, className: string) => Object.assign(document.createElement(tag), { className });
  const element = el("div", "ui-clip-strip");
  const scroller = el("div", "ui-clip-strip-scroll");
  scroller.tabIndex = 0;
  // Not "group": Pico styles those as joined-up buttons
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", opts.label);
  const row = el("div", "ui-clip-strip-row");
  const playhead = el("div", "ui-clip-strip-playhead");
  scroller.append(row);
  element.append(scroller, playhead);

  scroller.style.setProperty("--ui-clip-scale", String(SCALE.start));

  let items: Item[] = [];
  let current = -1;
  let scale = SCALE.start;
  let time = 0;
  let lastScroll = 0;
  let scrubbing = false;
  /** A trim, a move or a pinch is under way: scroll events aren't the user scrubbing. */
  let holding: "trim" | "move" | "pinch" | null = null;

  const length = (clip: StripClip) => clip.end - clip.start;
  const total = () => items.reduce((sum, { clip }) => sum + length(clip), 0);

  // --- Filmstrip tiles: only those near the visible part keep their pixels ---
  const tiles = new WeakMap<Element, { item: Item; index: number }>();
  const watcher = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const canvas = target as HTMLCanvasElement;
      canvas.dataset.near = isIntersecting ? "1" : "";
      if (isIntersecting) paintTile(canvas);
      else canvas.width = canvas.height = 0;
    }
  }, { root: scroller, rootMargin: "0px 400px" });

  function paintTile(canvas: HTMLCanvasElement) {
    const tile = tiles.get(canvas);
    if (!tile || !canvas.dataset.near) return;
    const { clip } = tile.item;
    if (!clip.paint) return;
    const left = tile.index * TILE;
    const width = Math.min(TILE, length(clip) * scale - left);
    const height = canvas.clientHeight;
    if (width <= 0 || !height) return;
    const density = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.round(height * density);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(density, density);
    const start = clip.start + left / scale;
    clip.paint(ctx, width, height, { start, end: start + width / scale });
  }

  function renderItem(item: Item) {
    const { clip, element: node, film } = item;
    const width = length(clip) * scale;
    node.style.width = `${width}px`;
    item.length.textContent = `${length(clip).toFixed(1)}s`;
    film.style.backgroundImage = clip.thumbnail ? `url("${clip.thumbnail}")` : "";
    const count = Math.max(1, Math.ceil(width / TILE));
    while (film.children.length > count) {
      watcher.unobserve(film.lastElementChild!);
      film.lastElementChild!.remove();
    }
    while (film.children.length < count) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 0;
      tiles.set(canvas, { item, index: film.children.length });
      film.append(canvas);
      watcher.observe(canvas);
    }
    [...film.children].forEach((child, index) => {
      const canvas = child as HTMLCanvasElement;
      canvas.style.left = `${index * TILE}px`;
      canvas.style.width = `${Math.max(0, Math.min(TILE, width - index * TILE))}px`;
      paintTile(canvas);
    });
    for (const edge of ["start", "end"] as const) {
      const grip = item.grips[edge];
      grip.setAttribute("aria-valuemin", clip.min.toFixed(2));
      grip.setAttribute("aria-valuemax", clip.max.toFixed(2));
      grip.setAttribute("aria-valuenow", clip[edge].toFixed(2));
      grip.setAttribute("aria-valuetext", formatTimecode(clip[edge]));
    }
  }

  function createItem(clip: StripClip): Item {
    const node = el("div", "ui-clip");
    const button = el("button", "ui-clip-body") as HTMLButtonElement;
    button.type = "button";
    const film = el("span", "ui-clip-film");
    const lengthLabel = el("span", "ui-clip-length");
    button.append(film, lengthLabel);
    const item: Item = { clip, element: node, button, film, length: lengthLabel, grips: {} as Item["grips"] };
    for (const edge of ["start", "end"] as const) {
      const grip = el("span", `ui-clip-grip ui-clip-grip--${edge}`);
      grip.tabIndex = 0;
      grip.setAttribute("role", "slider");
      grip.setAttribute("aria-label", edge === "start" ? "Clip start" : "Clip end");
      grip.addEventListener("pointerdown", (event) => startTrim(event, item, edge));
      grip.addEventListener("keydown", (event) => {
        const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (!direction) return;
        event.preventDefault();
        event.stopPropagation();
        opts.onGrab?.();
        opts.onTrim(items.indexOf(item), edge, clampEdge(item.clip, edge, item.clip[edge] + direction * (event.shiftKey ? 1 : step)), true);
      });
      item.grips[edge] = grip;
    }
    button.addEventListener("click", () => {
      if (!suppressClick) opts.onSelect(items.indexOf(item));
    });
    node.append(button, item.grips.start, item.grips.end);
    return item;
  }

  /** Shows these clips. Elements are kept by id, so focus survives an edit. */
  function setClips(clips: StripClip[]) {
    const known = new Map(items.map((item) => [item.clip.id, item]));
    items = clips.map((clip, index) => {
      const item = known.get(clip.id) ?? createItem(clip);
      known.delete(clip.id);
      item.clip = clip;
      item.button.setAttribute("aria-label", `Clip ${index + 1} of ${clips.length}: ${clip.label}, ${length(clip).toFixed(1)} seconds`);
      if (row.children[index] !== item.element) row.insertBefore(item.element, row.children[index] ?? null);
      return item;
    });
    for (const gone of known.values()) {
      [...gone.film.children].forEach((canvas) => watcher.unobserve(canvas));
      gone.element.remove();
    }
    items.forEach(renderItem);
    showCurrent();
    place();
  }

  function setCurrent(index: number) {
    if (index === current && items[index]?.element.classList.contains("is-current")) return;
    current = index;
    showCurrent();
  }

  function showCurrent() {
    items.forEach((item, index) => {
      item.element.classList.toggle("is-current", index === current);
      item.button.setAttribute("aria-pressed", String(index === current));
    });
  }

  /** Scrolls so `time` is under the playhead. */
  function place() {
    if (holding) return;
    scroller.scrollLeft = time * scale;
    lastScroll = scroller.scrollLeft;
  }

  function setTime(next: number) {
    time = next;
    // While the user scrolls, writing the position back would stop the glide
    if (!scrubbing) place();
  }

  function setScale(next: number) {
    scale = Math.min(SCALE.max, Math.max(SCALE.min, next));
    items.forEach(renderItem);
    scroller.style.setProperty("--ui-clip-scale", String(scale));
    const was = holding;
    holding = null;
    place();
    holding = was;
  }

  scroller.addEventListener("scroll", () => {
    if (holding || Math.abs(scroller.scrollLeft - lastScroll) < 2) return;
    lastScroll = scroller.scrollLeft;
    scrubbing = true;
    try {
      time = Math.min(total(), Math.max(0, scroller.scrollLeft / scale));
      opts.onGrab?.();
      opts.onScrub(time);
    } finally {
      scrubbing = false;
    }
  }, { passive: true });

  // --- Trimming ---

  const clampEdge = (clip: StripClip, edge: "start" | "end", value: number) =>
    edge === "start"
      ? Math.max(clip.min, Math.min(value, clip.end - minLength))
      : Math.min(clip.max, Math.max(value, clip.start + minLength));

  /**
   * Follows a pressed grip. `value` is where it starts, in seconds; `onMove` gets
   * each new value, `onEnd` the last one, or null when the drag was canceled.
   */
  function dragGrip(
    event: PointerEvent,
    { value: from, clamp, onMove, onEnd }: {
      value: number;
      clamp: (value: number) => number;
      onMove: (value: number) => void;
      onEnd: (value: number | null) => void;
    },
  ) {
    event.preventDefault();
    event.stopPropagation();
    holding = "trim";
    const grip = event.currentTarget as HTMLElement;
    grip.setPointerCapture(event.pointerId);
    grip.focus({ preventScroll: true });
    let lastX = event.clientX;
    let value = from;
    /** Where the pointer has got to, which can be past the limits. */
    let wanted = value;
    const move = (e: PointerEvent) => {
      const fineness = dragFineness(e, event.clientY);
      element.classList.toggle("is-fine", fineness > 0.5);
      wanted += ((e.clientX - lastX) / scale) * fineDragRate(fineness);
      lastX = e.clientX;
      const next = clamp(wanted);
      if (next === value) return;
      value = next;
      onMove(value);
    };
    const finish = (commit: boolean) => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", drop);
      grip.removeEventListener("lostpointercapture", cancel);
      window.removeEventListener("keydown", escape, true);
      element.classList.remove("is-fine");
      holding = null;
      onEnd(commit ? value : null);
      place();
    };
    const drop = () => finish(true);
    const cancel = () => finish(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", drop);
    grip.addEventListener("lostpointercapture", cancel);
    window.addEventListener("keydown", escape, true);
  }

  function startTrim(event: PointerEvent, item: Item, edge: "start" | "end") {
    if (event.button !== 0 || holding) return;
    opts.onGrab?.();
    const original = item.clip;
    // The row must not get shorter under the finger, or the scroll position would jump
    row.style.minWidth = `${row.offsetWidth}px`;
    element.classList.add("is-trimming");
    dragGrip(event, {
      value: original[edge],
      clamp: (value) => clampEdge(original, edge, value),
      onMove(value) {
        item.clip = { ...original, [edge]: value };
        renderItem(item);
        // The start grip follows the finger; the end of the clip stays where it is
        row.style.transform = edge === "start" ? `translateX(${(value - original.start) * scale}px)` : "";
        opts.onTrim(items.indexOf(item), edge, value, false);
      },
      onEnd(value) {
        item.clip = original;
        row.style.minWidth = row.style.transform = "";
        element.classList.remove("is-trimming");
        renderItem(item);
        opts.onTrim(items.indexOf(item), edge, value ?? original[edge], true);
      },
    });
  }

  // --- The lanes under the clips ---

  function createLane(lane: ClipStripLane) {
    const node = el("div", "ui-clip-lane");
    node.hidden = true;
    const shortest = lane.minLength ?? 0.2;
    let blocks: { block: StripBlock; button: HTMLButtonElement; label: HTMLElement; wave: SVGSVGElement | null }[] = [];
    let picked = -1;
    let current = -1;
    const markCurrent = (index: number) => {
      if (index === current) return;
      blocks[current]?.button.removeAttribute("aria-current");
      blocks[index]?.button.setAttribute("aria-current", "true");
      current = index;
    };

    // Positions follow the zoom through --ui-clip-scale, so zooming needn't touch every block
    function place(target: HTMLElement, { start, end, row: at = 0, wave }: StripBlock) {
      target.style.setProperty("--start", String(start));
      target.style.setProperty("--length", String(end - start));
      target.style.setProperty("--row", String(at));
      if (wave) target.style.setProperty("--wave-at", String(wave.at - start));
    }
    function placeGrips(block: StripBlock) {
      grips.forEach((grip, i) => {
        place(grip, block);
        const value = i ? block.end : block.start;
        grip.setAttribute("aria-valuemin", block.min.toFixed(2));
        grip.setAttribute("aria-valuemax", block.max.toFixed(2));
        grip.setAttribute("aria-valuenow", value.toFixed(2));
        grip.setAttribute("aria-valuetext", formatTimecode(value));
      });
    }

    const grips = (["start", "end"] as const).map((edge) => {
      const grip = el("span", `ui-clip-lane-grip ui-clip-lane-grip--${edge}`);
      grip.tabIndex = 0;
      grip.setAttribute("role", "slider");
      grip.setAttribute("aria-label", `${lane.itemLabel} ${edge}`);
      const limit = (block: StripBlock, value: number) => edge === "start"
        ? Math.max(block.min, Math.min(value, block.end - shortest))
        : Math.min(block.max, Math.max(value, block.start + shortest));
      grip.addEventListener("pointerdown", (event) => {
        const entry = blocks[picked];
        if (!entry || event.button !== 0 || holding) return;
        const { block } = entry;
        const index = picked;
        opts.onGrab?.();
        dragGrip(event, {
          value: block[edge],
          clamp: (value) => limit(block, value),
          onMove(value) {
            place(entry.button, { ...block, [edge]: value });
            placeGrips({ ...block, [edge]: value });
            lane.onTrim(index, edge, value, false);
          },
          onEnd(value) {
            place(entry.button, block);
            placeGrips(block);
            lane.onTrim(index, edge, value ?? block[edge], true);
          },
        });
      });
      grip.addEventListener("keydown", (event) => {
        const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        const block = blocks[picked]?.block;
        if (!direction || !block) return;
        event.preventDefault();
        event.stopPropagation();
        opts.onGrab?.();
        lane.onTrim(picked, edge, limit(block, block[edge] + direction * (event.shiftKey ? 1 : LANE_STEP)), true);
      });
      return grip;
    });

    const clampMove = (block: StripBlock, value: number) => Math.max(0, Math.min(value, block.moveMax ?? Infinity));

    function createBlock() {
      const button = el("button", "ui-clip-lane-block") as HTMLButtonElement;
      button.type = "button";
      const label = el("span", "ui-clip-lane-text");
      button.append(label);
      const index = () => blocks.findIndex((other) => other.button === button);
      button.addEventListener("click", () => {
        if (!suppressClick) lane.onSelect(index());
      });
      button.addEventListener("keydown", (event) => {
        const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (event.key === "Delete" || event.key === "Backspace") lane.onDelete(index());
        else if (direction && lane.onMove) {
          const { block } = blocks[index()];
          opts.onGrab?.();
          lane.onMove(index(), clampMove(block, block.start + direction * (event.shiftKey ? 1 : LANE_STEP)), true);
        } else return;
        event.preventDefault();
        event.stopPropagation();
      });
      // Tab goes through the items first, then to the grips
      if (grips[0].isConnected) grips[0].before(button);
      else node.append(button);
      return { button, label, wave: null };
    }

    function showWave(entry: (typeof blocks)[number], wave: StripBlock["wave"]) {
      if (!wave) {
        entry.wave?.remove();
        entry.wave = null;
        return;
      }
      if (!entry.wave) {
        entry.wave = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        entry.wave.setAttribute("class", "ui-clip-lane-wave");
        entry.wave.setAttribute("preserveAspectRatio", "none");
        entry.wave.setAttribute("aria-hidden", "true");
        entry.wave.append(document.createElementNS("http://www.w3.org/2000/svg", "path"));
        entry.button.prepend(entry.wave);
      }
      entry.wave.style.setProperty("--wave-length", String(wave.length));
      const path = entry.wave.firstElementChild!;
      if (path.getAttribute("d") === wave.path) return;
      entry.wave.setAttribute("viewBox", `0 -1 ${wave.width} 2`);
      path.setAttribute("d", wave.path);
    }

    return {
      node,
      markCurrent,
      /** Shows these items (none hides the lane); `index` is the picked one, with grips. */
      set(next: StripBlock[], index: number) {
        node.hidden = !next.length;
        // The items may be others now: the caller marks the current one again
        markCurrent(-1);
        node.style.setProperty("--rows", String(Math.max(0, ...next.map((block) => block.row ?? 0)) + 1));
        while (blocks.length > next.length) blocks.pop()!.button.remove();
        next.forEach((block, i) => {
          const entry = (blocks[i] ??= { block, ...createBlock() });
          if (entry.label.textContent !== block.text) entry.label.textContent = entry.button.title = block.text;
          entry.block = block;
          showWave(entry, block.wave);
          place(entry.button, block);
          entry.button.setAttribute("aria-pressed", String(i === index));
        });
        picked = next[index] ? index : -1;
        if (picked < 0) grips.forEach((grip) => grip.remove());
        else {
          placeGrips(next[picked]);
          if (!grips[0].isConnected) node.append(...grips);
        }
      },
      /** What holding `target` starts, or null when nothing there can be moved. */
      holdFor(target: Node): (() => void) | null {
        const index = blocks.findIndex(({ button }) => button.contains(target));
        if (index < 0 || !lane.onMove) return null;
        return () => {
          if (!press || holding || !blocks[index]) return;
          const entry = blocks[index];
          const { block } = entry;
          const { wave } = block;
          const length = block.end - block.start;
          let value = block.start;
          let wanted = value;
          const startY = press.y;
          const show = (start: number) => {
            const at = { ...block, start, end: start + length, wave: wave && { ...wave, at: wave.at + start - block.start } };
            place(entry.button, at);
            if (index === picked) placeGrips(at);
          };
          const moved = () => {
            const next = clampMove(block, wanted);
            if (next === value) return;
            value = next;
            show(value);
            lane.onMove!(index, value, false);
          };
          entry.button.classList.add("is-dragging");
          beginHold({
            onDrag(event, dx) {
              wanted += (dx / scale) * fineDragRate(dragFineness(event, startY));
              moved();
            },
            onGlide(dx) {
              wanted += dx / scale;
              moved();
            },
            onEnd(commit) {
              entry.button.classList.remove("is-dragging");
              show(block.start);
              lane.onMove!(index, commit ? value : block.start, true);
            },
          });
        };
      },
    };
  }

  const lanes = new Map(Object.entries(opts.lanes ?? {}).map(([name, lane]) => [name, createLane(lane)]));
  scroller.append(...[...lanes.values()].map(({ node }) => node));

  /** Shows these items in a lane (none hides it); `index` is the picked one, with grips. */
  function setLane(name: string, blocks: StripBlock[], index: number) {
    lanes.get(name)?.set(blocks, index);
  }

  /** Marks the item at the playhead, -1 for none. setLane() clears it. */
  function setLaneCurrent(name: string, index: number) {
    lanes.get(name)?.markCurrent(index);
  }

  // --- Mouse panning, and hold to move ---

  let suppressClick = false;
  let press: { id: number; x: number; y: number; lastX: number; scroll: number; timer: number; panning: boolean; mouse: boolean } | null = null;
  let endMove: ((commit: boolean) => void) | null = null;
  let moveTo: ((event: PointerEvent) => void) | null = null;

  scroller.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || holding || press) return;
    suppressClick = false;
    opts.onGrab?.();
    const target = event.target as Node;
    const item = items.find(({ element: node }) => node.contains(target));
    let hold = item && items.length > 1 ? () => startMove(item) : null;
    for (const lane of lanes.values()) hold ??= lane.holdFor(target);
    press = {
      id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, scroll: scroller.scrollLeft,
      timer: 0, panning: false, mouse: event.pointerType === "mouse",
    };
    if (hold) press.timer = window.setTimeout(hold, HOLD_MS);
  });
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);

  function onMove(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    if (moveTo) {
      moveTo(event);
      return;
    }
    const dx = event.clientX - press.x;
    if (Math.hypot(dx, event.clientY - press.y) > HOLD_SLOP) {
      clearTimeout(press.timer);
      // Touch scrolls by itself; a mouse drag has to be turned into scrolling
      if (press.mouse) press.panning = true;
    }
    if (press.panning) {
      suppressClick = true;
      press.scroll -= (event.clientX - press.lastX) * fineDragRate(dragFineness(event, press.y));
      scroller.scrollLeft = press.scroll;
      press.lastX = event.clientX;
    }
  }
  function onUp(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    clearTimeout(press.timer);
    press = null;
    endMove?.(true);
    // The click that follows this press is over by then; later keyboard clicks count
    setTimeout(() => (suppressClick = false));
  }
  function onCancel(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    clearTimeout(press.timer);
    press = null;
    endMove?.(false);
    suppressClick = false;
  }
  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !endMove) return;
    event.preventDefault();
    event.stopPropagation();
    press = null;
    endMove(false);
  };
  window.addEventListener("keydown", onEscape, true);

  /** A held item now follows the pointer, until it is let go or Escape is pressed. */
  function beginHold({ onDrag, onGlide, onEnd }: {
    onDrag: (event: PointerEvent, dx: number) => void;
    /** The strip scrolled by `dx` because the pointer is near an edge. */
    onGlide: (dx: number) => void;
    onEnd: (commit: boolean) => void;
  }) {
    holding = "move";
    suppressClick = true;
    navigator.vibrate?.(10);
    let x = press!.lastX;
    const box = scroller.getBoundingClientRect();
    const glide = window.setInterval(() => {
      const inside = x - box.left;
      const by = inside < 40 ? -8 : inside > box.width - 40 ? 8 : 0;
      if (!by) return;
      const before = scroller.scrollLeft;
      scroller.scrollLeft += by;
      if (scroller.scrollLeft !== before) onGlide(scroller.scrollLeft - before);
    }, 16);
    moveTo = (event) => {
      const dx = event.clientX - x;
      x = event.clientX;
      onDrag(event, dx);
    };
    endMove = (commit) => {
      endMove = moveTo = null;
      clearInterval(glide);
      holding = null;
      onEnd(commit);
      place();
    };
  }

  function startMove(item: Item) {
    if (!press || holding) return;
    const from = items.indexOf(item);
    if (from < 0) return;
    let to = from;
    let pointerX = press.lastX;
    element.classList.add("is-moving");
    item.element.classList.add("is-dragging");
    const box = scroller.getBoundingClientRect();
    const centerOf = (index: number) => box.width / 2 + (index + 0.5) * SMALL;
    const update = () => {
      const at = pointerX - box.left + scroller.scrollLeft;
      item.element.style.transform = `translateX(${at - centerOf(from)}px)`;
      to = Math.min(items.length - 1, Math.max(0, Math.round((at - box.width / 2) / SMALL - 0.5)));
      items.forEach(({ element: node }, index) => {
        node.classList.toggle("is-drop-before", index === to && to < from);
        node.classList.toggle("is-drop-after", index === to && to > from);
      });
    };
    beginHold({
      onDrag(event) {
        pointerX = event.clientX;
        update();
      },
      onGlide: update,
      onEnd(commit) {
        element.classList.remove("is-moving");
        item.element.classList.remove("is-dragging");
        item.element.style.transform = "";
        items.forEach(({ element: node }) => node.classList.remove("is-drop-before", "is-drop-after"));
        if (commit && to !== from) opts.onMove(from, to);
      },
    });
    scroller.scrollLeft = centerOf(from) - (pointerX - box.left);
    update();
  }

  // --- Pinch and wheel zoom ---

  let pinch: { distance: number; scale: number } | null = null;
  const spread = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  scroller.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 2 || (holding && holding !== "pinch")) return;
    if (press) clearTimeout(press.timer);
    press = null;
    holding = "pinch";
    pinch = { distance: spread(event.touches), scale };
  }, { passive: true });
  // Not passive: a held clip or a pinch must not scroll the strip or the page
  scroller.addEventListener("touchmove", (event) => {
    if (!holding) return;
    if (event.cancelable) event.preventDefault();
    if (pinch && event.touches.length === 2) setScale((pinch.scale * spread(event.touches)) / pinch.distance);
  }, { passive: false });
  const endPinch = (event: TouchEvent) => {
    if (!pinch || event.touches.length >= 2) return;
    pinch = null;
    if (holding === "pinch") holding = null;
    place();
  };
  scroller.addEventListener("touchend", endPinch);
  scroller.addEventListener("touchcancel", endPinch);
  scroller.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (!holding) setScale(scale * Math.exp(-event.deltaY * 0.005));
  }, { passive: false });
  // Long press must not open the browser's menu or start dragging the button
  scroller.addEventListener("contextmenu", (event) => { if (press || holding) event.preventDefault(); });
  scroller.addEventListener("dragstart", (event) => event.preventDefault());

  const resized = new ResizeObserver(() => {
    if (holding) return;
    items.forEach(renderItem);
    place();
  });
  resized.observe(scroller);

  return {
    element,
    setClips,
    setLane,
    setLaneCurrent,
    /** The user is dragging or pinching: don't change the clips now. */
    isHeld: () => !!holding,
    /** Swaps in filmstrips that have finished loading. */
    setPaints(paintFor: (id: number) => TimelinePaint | null | undefined) {
      for (const item of items) {
        const paint = paintFor(item.clip.id) ?? null;
        if (paint === item.clip.paint) continue;
        item.clip = { ...item.clip, paint };
        ([...item.film.children] as HTMLCanvasElement[]).forEach(paintTile);
      }
    },
    setCurrent,
    setTime,
    /** Zooms by `factor` (> 1 zooms in) around the playhead. */
    zoomBy: (factor: number) => setScale(scale * factor),
    destroy() {
      endMove?.(false);
      watcher.disconnect();
      resized.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onEscape, true);
      element.remove();
    },
  };
}

export type ClipStrip = ReturnType<typeof createClipStrip>;

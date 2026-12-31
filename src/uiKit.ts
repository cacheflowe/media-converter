/** Shared DOM helpers matching the styles in `src/ui-kit.css`. */

import { fineDragRate } from "./fineDrag";

export const UI_ICONS = {
  media:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/>',
  audio:
    '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>',
  "arrow-up": '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  "arrow-down": '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  grip: '<path d="M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01" stroke-width="3"/>',
  "arrow-left": '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  "arrow-right": '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  redact:
    '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  "bg-remove":
    '<path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4"/><circle cx="12" cy="12" r="3"/>',
  "mark-in": '<path d="M5 4v16"/><path d="M9 12h11"/><path d="m13 8-4 4 4 4"/>',
  "mark-out": '<path d="M19 4v16"/><path d="M15 12H4"/><path d="m11 8 4 4-4 4"/>',
  "frame-prev": '<path d="M6 5v14"/><path d="m18 6-8 6 8 6z"/>',
  "frame-next": '<path d="M18 5v14"/><path d="m6 6 8 6-8 6z"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  "zoom-in": '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M11 8v6"/><path d="M8 11h6"/>',
  "zoom-out": '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M8 11h6"/>',
  scissors:
    '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/>',
  merge: '<path d="m8 6 4-4 4 4"/><path d="M12 2v10.3a4 4 0 0 1-1.17 2.87L4 22"/><path d="m20 22-5-5"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  scenes:
    '<rect x="2" y="6" width="6" height="12" rx="1"/><rect x="9" y="6" width="6" height="12" rx="1"/><rect x="16" y="6" width="6" height="12" rx="1"/>',
  transcript: '<path d="M3 6h11M3 10h11M3 14h7M3 18h5"/><path d="M19 4v16M17 4h4M17 20h4"/>',
  "text-scan":
    '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 8h8"/><path d="M12 8v8"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
  resize: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
  compress: '<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>',
  format: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h6"/><path d="M9 18h4"/>',
  rotate: '<path d="M12 5H6a2 2 0 0 0-2 2v3"/><path d="m9 8 3-3-3-3"/><path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>',
  sparkles: '<path d="m11 3 1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M19 15v5"/><path d="M16.5 17.5h5"/>',
  speed: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
  captions: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h4"/><path d="M14 15h3"/><path d="M7 11h2"/><path d="M12 11h5"/>',
  waveform: '<path d="M2 12h1"/><path d="M6 8v8"/><path d="M10 4v16"/><path d="M14 8v8"/><path d="M18 6v12"/><path d="M22 12h-1"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18"/><path d="M17 3v18"/><path d="M3 12h18"/><path d="M3 7.5h4"/><path d="M3 16.5h4"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  upscale: '<rect x="3" y="11" width="10" height="10" rx="1"/><path d="M14 3h7v7"/><path d="m21 3-8 8"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
} as const;

export type UiIconName = keyof typeof UI_ICONS;

export function uiIcon(name: UiIconName): string {
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICONS[name]}</svg>`;
}

export function uiButton(label: string, onClick: () => void, className = "secondary outline"): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  element.addEventListener("click", onClick);
  return element;
}

export function uiHint(text: string, tag: "p" | "small" = "p"): HTMLElement {
  const element = document.createElement(tag);
  element.className = "ui-hint";
  element.textContent = text;
  return element;
}

/**
 * Starts a long task's progress display: marks `region` busy for assistive tech
 * and shows `bar` as indeterminate until the first `bar.value = …` update
 * (model downloads and pipeline setup happen before any progress callback).
 * Pair the region with `.ui-progress-region` so Pico's busy spinner stays hidden.
 */
export function uiProgressStart(region: HTMLElement, bar: HTMLProgressElement) {
  region.classList.add("ui-progress-region");
  region.setAttribute("aria-busy", "true");
  bar.removeAttribute("value");
}

/** Ends a progress display started with `uiProgressStart`. */
export function uiProgressEnd(region: HTMLElement) {
  region.removeAttribute("aria-busy");
}

// --- Form field markup (HTML strings for the workspace templates) ---

const attr = (name: string, value: string | number | undefined) => (value === undefined ? "" : ` ${name}="${value}"`);

export type UiRangeFieldOptions = {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number | "any";
  value: number;
  name?: string;
  /** Initial readout text. */
  readout?: string;
  /** Readout element id. Default `${id}-value`. */
  readoutId?: string;
  /** Extra readout classes, e.g. "time-val-primary". */
  readoutClass?: string;
  /**
   * Auto-updated readout: `{v}` is replaced with the value, e.g. "{v} px".
   * Leave out when the workflow writes its own readout text.
   */
  format?: string;
  /** Markup after the readout chip (e.g. a bitrate tag). */
  after?: string;
  /** Labels under the two ends of the track, e.g. ["Smaller", "Better"]. */
  scale?: [string, string];
  /** Id for the wrapper (e.g. to hide the whole field). */
  wrapperId?: string;
  hidden?: boolean;
};

/**
 * Slider field (`.ui-range`): label + value chip on one line, a filled track,
 * optional end labels. Call `uiBindRanges(root)` once to keep fills and
 * `format` readouts current.
 */
export function uiRangeField(o: UiRangeFieldOptions): string {
  const readoutId = o.readoutId ?? `${o.id}-value`;
  const readout = o.readout ?? (o.format ? o.format.replace("{v}", String(o.value)) : String(o.value));
  return /*html*/ `<div class="ui-range"${attr("id", o.wrapperId)}${o.hidden ? " hidden" : ""}>
    <div class="ui-range-head">
      <label for="${o.id}">${o.label}</label>
      <span class="ui-range-readout"><output id="${readoutId}" for="${o.id}" class="time-val${o.readoutClass ? ` ${o.readoutClass}` : ""}"${attr("data-format", o.format)}>${readout}</output>${o.after ?? ""}</span>
    </div>
    <input type="range" id="${o.id}"${attr("name", o.name)} min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}" />${
      o.scale ? `\n    <div class="ui-range-scale" aria-hidden="true"><span>${o.scale[0]}</span><span>${o.scale[1]}</span></div>` : ""
    }
  </div>`;
}

const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;

/**
 * Keeps every `.ui-range` slider in `root` current: the track fill follows the
 * value (also when code sets `.value`), and readouts with `data-format` show it.
 * Holding Shift while dragging one with the mouse moves it more slowly.
 */
export function uiBindRanges(root: Document | ShadowRoot | HTMLElement) {
  for (const input of root.querySelectorAll<HTMLInputElement>('.ui-range input[type="range"]')) {
    if (input.dataset.uiRange) continue;
    input.dataset.uiRange = "1";
    const field = input.closest(".ui-range")!;
    const output = field.querySelector<HTMLOutputElement>("output[data-format]");
    const update = () => {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const v = Number(nativeValue.get!.call(input));
      input.style.setProperty("--ui-range-pct", `${max > min ? ((v - min) / (max - min)) * 100 : 0}%`);
      if (output) output.textContent = output.dataset.format!.replace("{v}", String(v));
    };
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => nativeValue.get!.call(input),
      set: (v: string) => {
        nativeValue.set!.call(input, v);
        update();
      },
    });
    input.addEventListener("input", update);
    input.addEventListener("change", update);
    bindFineRangeDrag(input);
    update();
  }
}

/** Takes over a slider's mouse drag, since browsers can't slow theirs. Touch and keys stay native. */
function bindFineRangeDrag(input: HTMLInputElement) {
  input.addEventListener("mousedown", (down) => {
    if (down.button !== 0 || input.disabled) return;
    const rect = input.getBoundingClientRect();
    const min = Number(input.min || 0);
    const length = Number(input.max || 100) - min;
    // The thumb's center travels the slider's width less one thumb (1.25rem, from Pico)
    const thumb = 1.25 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const travel = rect.width - thumb;
    if (travel <= 0 || length <= 0) return;
    down.preventDefault();
    input.focus();
    const before = input.value;
    const set = (value: number) => {
      const old = input.value;
      input.value = String(Math.min(min + length, Math.max(min, value)));
      if (input.value !== old) input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    };
    // A press on the thumb holds it where it was caught; anywhere else brings it to the pointer
    let wanted = Number(before);
    const pointed = min + ((down.clientX - rect.left - thumb / 2) / travel) * length;
    if (Math.abs(pointed - wanted) > (thumb / 2 / travel) * length) set((wanted = pointed));
    let lastX = down.clientX;
    const move = (e: MouseEvent) => {
      wanted += ((e.clientX - lastX) / travel) * length * fineDragRate(e.shiftKey ? 1 : 0);
      lastX = e.clientX;
      set(wanted);
    };
    const end = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
      window.removeEventListener("blur", end);
      if (input.value !== before) input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
    window.addEventListener("blur", end);
  });
}

export type UiNumberFieldOptions = {
  id: string;
  label: string;
  /** Unit shown inside the field, e.g. "s", "px", "MB". */
  unit: string;
  min?: number;
  max?: number;
  step?: number | "any";
  value?: number | string;
  placeholder?: string;
  name?: string;
};

/** Number field with its unit inside the box (`.ui-input-unit`), label above. */
export function uiNumberField(o: UiNumberFieldOptions): string {
  return /*html*/ `<label for="${o.id}" class="ui-number-field">${o.label}
    <span class="ui-input-unit" data-unit="${o.unit}"><input type="number" id="${o.id}"${attr("name", o.name)}${attr("min", o.min)}${attr("max", o.max)}${attr("step", o.step)}${attr("value", o.value)}${attr("placeholder", o.placeholder)} /></span>
  </label>`;
}

export type UiSwitchOptions = {
  id: string;
  /** Label text (HTML allowed). */
  label: string;
  name?: string;
  checked?: boolean;
};

/** A styled switch (`.ui-switch`): a role="switch" checkbox with its label. */
export function uiSwitch(o: UiSwitchOptions): string {
  return /*html*/ `<label class="ui-switch" for="${o.id}">
    <input type="checkbox" role="switch" id="${o.id}"${attr("name", o.name)}${o.checked ? " checked" : ""} /> ${o.label}
  </label>`;
}

/**
 * A feature switch and the settings it reveals (`.ui-switch-group`): the body
 * shows only while the switch is on. CSS does the hiding, so it also follows
 * code that sets `.checked` directly; don't toggle the body's display in JS.
 */
export function uiSwitchGroup(o: UiSwitchOptions & { bodyId?: string; bodyClass?: string }, body: string): string {
  const bodyClass = o.bodyClass ? ` ${o.bodyClass}` : "";
  return /*html*/ `<div class="ui-switch-group">
  ${uiSwitch(o)}
  <div class="ui-switch-body${bodyClass}"${attr("id", o.bodyId)}>${body}</div>
</div>`;
}

/**
 * A badge for a collapsible card's `<summary>` that shows only while something
 * inside the card is on: a feature switch (uiSwitchGroup()), or a checked
 * control or option marked `data-marks-on`. CSS does the work, so it also
 * follows code that sets `.checked`. Set `data-idle` on the `<details>` while
 * a switch is on but has nothing to do yet (e.g. a crop of the full frame).
 */
export const uiStatus = (label = "On") => /*html*/ `<span class="ui-status"><span>${label}</span></span>`;

/** The grip that drags a row of a `uiSortable()` list (`.ui-drag-handle`). */
export function uiDragHandle(label: string): HTMLButtonElement {
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "ui-drag-handle";
  handle.innerHTML = uiIcon("grip");
  handle.title = "Drag to reorder (or press the up / down arrow keys)";
  handle.setAttribute("aria-label", `${label}: drag, or press the up and down arrow keys, to reorder`);
  return handle;
}

/**
 * Lets the rows (children) of `list` be reordered by their `uiDragHandle()`:
 * mouse, touch and pen drags, or Up / Down on the focused handle. Escape cancels
 * a drag. `onMove` gets the row's old and new index and must re-render the list
 * right away; rows may be rebuilt freely. Dragging has no single-tap equivalent,
 * so give rows Move up / Move down buttons as well.
 */
export function uiSortable(list: HTMLElement, onMove: (from: number, to: number) => void) {
  const rows = () => Array.from(list.children) as HTMLElement[];
  const handleOf = (event: Event) => {
    const handle = (event.target as Element).closest<HTMLButtonElement>(".ui-drag-handle");
    return handle && !handle.matches(":disabled") ? handle : null;
  };

  list.addEventListener("keydown", (event) => {
    const handle = handleOf(event);
    if (!handle || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    const all = rows();
    const from = all.findIndex((row) => row.contains(handle));
    const to = from + (event.key === "ArrowUp" ? -1 : 1);
    if (from < 0 || to < 0 || to >= all.length) return;
    onMove(from, to);
    rows()[to]?.querySelector<HTMLElement>(".ui-drag-handle")?.focus();
  });

  list.addEventListener("pointerdown", (event) => {
    const handle = handleOf(event);
    if (!handle || event.button !== 0) return;
    event.preventDefault();
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    const all = rows();
    const from = all.findIndex((row) => row.contains(handle));
    const row = all[from];
    // Measured from the list, so scrolling while dragging keeps the row under the pointer
    const pointerY = (e: PointerEvent) => e.clientY - list.getBoundingClientRect().top + list.scrollTop;
    const startY = pointerY(event);
    const centers = all.map((el) => el.offsetTop + el.offsetHeight / 2);
    let to = from;
    row.classList.add("is-dragging");

    const move = (e: PointerEvent) => {
      const dy = pointerY(e) - startY;
      row.style.transform = `translateY(${dy}px)`;
      const center = centers[from] + dy;
      to = centers.filter((c, i) => i !== from && c < center).length;
      all.forEach((el, i) => {
        el.classList.toggle("is-drop-before", i === to && to < from);
        el.classList.toggle("is-drop-after", i === to && to > from);
      });
    };
    const finish = (commit: boolean) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", drop);
      handle.removeEventListener("lostpointercapture", cancel);
      window.removeEventListener("keydown", escape, true);
      row.classList.remove("is-dragging");
      row.style.transform = "";
      all.forEach((el) => el.classList.remove("is-drop-before", "is-drop-after"));
      if (commit && to !== from) onMove(from, to);
    };
    const drop = () => finish(true);
    const cancel = () => finish(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      cancel();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", drop);
    // Also covers pointercancel and the row being removed mid-drag
    handle.addEventListener("lostpointercapture", cancel);
    window.addEventListener("keydown", escape, true);
  });
}

export type UiToastTone = "info" | "success" | "warn";

/**
 * A short-lived notice in the corner (`.ui-toast`), announced politely to
 * assistive tech. Toasts stack in one region per root and leave after
 * `duration` ms (or on their close button).
 */
export function uiToast(root: Document | ShadowRoot, message: string, { tone = "info", duration = 5000 }: { tone?: UiToastTone; duration?: number } = {}) {
  const host = root instanceof Document ? root.body : root;
  let region = host.querySelector<HTMLElement>(":scope > .ui-toast-region");
  if (!region) {
    region = document.createElement("div");
    region.className = "ui-toast-region";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    host.append(region);
  }
  const toast = document.createElement("div");
  toast.className = `ui-toast ui-toast--${tone}`;
  const text = document.createElement("span");
  text.textContent = message;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "ui-toast-close";
  close.setAttribute("aria-label", "Dismiss");
  close.innerHTML = uiIcon("close");
  const remove = () => toast.remove();
  close.addEventListener("click", remove);
  toast.append(text, close);
  region.append(toast);
  setTimeout(remove, duration);
  return toast;
}

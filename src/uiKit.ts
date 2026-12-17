/** Shared DOM helpers matching the styles in `src/ui-kit.css`. */

export const UI_ICONS = {
  media:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-5-5L5 19"/>',
  audio:
    '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
  "arrow-up": '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  redact:
    '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  "bg-remove":
    '<path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4"/><circle cx="12" cy="12" r="3"/>',
  "mark-in": '<path d="M5 4v16"/><path d="M9 12h11"/><path d="m13 8-4 4 4 4"/>',
  "mark-out": '<path d="M19 4v16"/><path d="M15 12H4"/><path d="m11 8 4 4-4 4"/>',
  "frame-prev": '<path d="M6 5v14"/><path d="m18 6-8 6 8 6z"/>',
  "frame-next": '<path d="M18 5v14"/><path d="m6 6 8 6-8 6z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  scenes:
    '<rect x="2" y="6" width="6" height="12" rx="1"/><rect x="9" y="6" width="6" height="12" rx="1"/><rect x="16" y="6" width="6" height="12" rx="1"/>',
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

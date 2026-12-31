// The caption look (burn-in switch, position, size, highlight, uppercase), shared by
// the Captions panel and the timeline (markup: captionStyleFields() in src/templates/sharedCards.ts).
import { HIGHLIGHT_COLORS, type CaptionStyle } from "./captions";
import type { ToolkitRoot } from "./toolkitCore";

export type SavedCaptionStyle = Record<string, string | boolean>;

export function createCaptionStyle(root: ToolkitRoot, prefix: string, onChange: () => void) {
  const get = <T extends HTMLElement>(id: string) => {
    const element = root.getElementById(`${prefix}-${id}`);
    if (!element) throw new Error(`Missing caption control #${prefix}-${id}.`);
    return element as T;
  };
  const selects = { position: get<HTMLSelectElement>("position"), size: get<HTMLSelectElement>("size"), color: get<HTMLSelectElement>("color") };
  const checks = { burn: get<HTMLInputElement>("burn"), uppercase: get<HTMLInputElement>("uppercase") };
  [...Object.values(selects), ...Object.values(checks)].forEach((control) => control.addEventListener("change", onChange));

  return {
    /** Whether captions go into the picture. */
    burns: () => checks.burn.checked,
    read: (): CaptionStyle => ({
      position: selects.position.value as CaptionStyle["position"],
      size: selects.size.value as CaptionStyle["size"],
      highlight: HIGHLIGHT_COLORS[selects.color.value] ?? null,
      uppercase: checks.uppercase.checked,
    }),
    save: (): SavedCaptionStyle => ({
      ...Object.fromEntries(Object.entries(selects).map(([id, select]) => [id, select.value])),
      ...Object.fromEntries(Object.entries(checks).map(([id, check]) => [id, check.checked])),
    }),
    restore(saved: SavedCaptionStyle) {
      for (const [id, select] of Object.entries(selects)) {
        if ([...select.options].some((option) => option.value === saved[id])) select.value = String(saved[id]);
      }
      for (const [id, check] of Object.entries(checks)) {
        if (typeof saved[id] === "boolean") check.checked = saved[id];
      }
      // The switch reveals its settings through :has(), so nothing else needs telling
    },
  };
}

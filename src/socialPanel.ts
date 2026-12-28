// Wires the "Social format" panel (markup: socialFormatCard in
// src/templates/sharedCards.ts) for the video and image workspaces.
// The workspace owns the crop and export; this module only owns the controls.

import { socialPreset, type SocialMode, type SocialPreset, type SocialTarget } from "./socialFormat";
import type { ToolkitRoot } from "./toolkitCore";

export interface SocialSettings {
  preset: SocialPreset;
  mode: SocialMode;
  /** Output size and background for "fit" mode (also the output size for "fill"). */
  target: SocialTarget;
  aspect: number;
}

export interface SocialPanel {
  /** Current settings, or null when the panel is off. */
  get(): SocialSettings | null;
  /** Turn the panel off (e.g. when a new file is loaded). */
  reset(): void;
}

export function createSocialPanel(
  root: ToolkitRoot,
  prefix: "video" | "img",
  onChange: (settings: SocialSettings | null) => void,
): SocialPanel {
  const q = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(`${prefix}-social-${id}`) as T | null;
    if (!el) throw new Error(`Missing social format control #${prefix}-social-${id}.`);
    return el;
  };
  const enable = q<HTMLInputElement>("enable");
  const controls = q<HTMLDivElement>("controls");
  const preset = q<HTMLSelectElement>("preset");
  const bgWrap = q<HTMLDivElement>("bg-wrap");
  const bg = q<HTMLSelectElement>("bg");
  const color = q<HTMLInputElement>("color");
  const hint = q<HTMLElement>("hint");
  // Video only: the crop box can follow a person (wired by the workspace)
  const follow = root.getElementById(`${prefix}-social-follow`);
  const modeRadios = Array.from(
    (controls.querySelectorAll(`input[name="${prefix}-social-mode"]`) as NodeListOf<HTMLInputElement>),
  );

  function get(): SocialSettings | null {
    if (!enable.checked) return null;
    const p = socialPreset(preset.value);
    if (!p) return null;
    const mode = (modeRadios.find((r) => r.checked)?.value ?? "fill") as SocialMode;
    const background = bg.value === "custom" ? color.value : bg.value;
    return { preset: p, mode, aspect: p.width / p.height, target: { width: p.width, height: p.height, background } };
  }

  function update() {
    const s = get();
    bgWrap.hidden = s?.mode !== "fit";
    if (follow) follow.hidden = s?.mode !== "fill";
    color.hidden = bg.value !== "custom";
    if (s) {
      const size = `${s.preset.width}×${s.preset.height}`;
      const what = prefix === "video" ? "frame" : "image";
      hint.textContent =
        s.mode === "fill"
          ? `Drag the crop box on the preview to choose what stays in the ${what}. Exports at ${size}; replaces Resize.`
          : `The whole ${what} is scaled to fit ${size}, and the space around it is filled. Replaces Resize.`;
    }
    onChange(s);
  }

  enable.addEventListener("change", update);
  preset.addEventListener("change", update);
  bg.addEventListener("change", update);
  color.addEventListener("input", update);
  modeRadios.forEach((r) => r.addEventListener("change", update));

  return {
    get,
    reset() {
      if (!enable.checked) return;
      enable.checked = false;
      update();
    },
  };
}

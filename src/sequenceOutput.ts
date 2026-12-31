// The output settings of the timeline
// (markup: sequenceOutputFields() in src/templates/sharedCards.ts).
import type { VideoCodec } from "mediabunny";
import { populateVideoCodecs } from "./shared";
import type { ToolkitRoot } from "./toolkitCore";
import type { SequenceSettings } from "./videoSequence";

const FIELDS = ["format", "codec", "size", "fps", "quality"] as const;

export type SavedOutput = Record<string, string | boolean>;

export function createSequenceOutput(root: ToolkitRoot, prefix: string) {
  const get = <T extends HTMLElement>(id: string) => {
    const element = root.getElementById(`${prefix}-${id}`);
    if (!element) throw new Error(`Missing output control #${prefix}-${id}.`);
    return element as T;
  };
  const fields = get<HTMLFieldSetElement>("settings");
  const [format, codec, size, fps, quality] = FIELDS.map((id) => get<HTMLSelectElement>(id));
  const keepAudio = get<HTMLInputElement>("audio");
  const dimensions = get<HTMLElement>("dimensions");
  const options = get<HTMLFieldSetElement>("export-options");
  const separate = get<HTMLInputElement>("separate");
  const copy = get<HTMLInputElement>("copy");
  format.addEventListener("change", () => populateVideoCodecs(codec, format.value));

  /** The settings; "match first clip" uses `first`. */
  function read(first?: { width: number; height: number }): SequenceSettings {
    const fixed = size.value === "first" ? null : size.value.split("x").map(Number);
    return {
      container: format.value === "webm" ? "webm" : "mp4",
      codec: codec.value as VideoCodec,
      width: fixed?.[0] ?? Math.max(2, Math.round((first?.width ?? 0) / 2) * 2),
      height: fixed?.[1] ?? Math.max(2, Math.round((first?.height ?? 0) / 2) * 2),
      frameRate: Number(fps.value),
      quality: Number(quality.value),
      keepAudio: keepAudio.checked,
    };
  }

  return {
    fields,
    options,
    read,
    /** Export each clip as its own file. */
    isSeparate: () => separate.checked,
    /** Copy the encoded video and sound instead of encoding them again. */
    isCopy: () => copy.checked,
    /** "Match first clip" is chosen. */
    matchesClip: () => size.value === "first",
    describe(first?: { width: number; height: number }, others = "Other aspect ratios fit inside black bars.") {
      for (const select of [format, codec, size, fps, quality]) select.disabled = copy.checked;
      if (copy.checked) {
        dimensions.textContent = "Copying keeps each clip's own size, frame rate and quality.";
        return;
      }
      const { width, height, frameRate } = read(first);
      dimensions.textContent = first
        ? `${width} x ${height}, ${frameRate} fps. ${others}`
        : "Output size follows the first section unless a preset is selected.";
    },
    save: (): SavedOutput => ({
      ...Object.fromEntries(FIELDS.map((id) => [id, get<HTMLSelectElement>(id).value])),
      audio: keepAudio.checked,
      separate: separate.checked,
      copy: copy.checked,
    }),
    /** Puts saved settings back, leaving out any this browser doesn't offer. */
    restore(saved: SavedOutput) {
      for (const id of FIELDS) {
        const select = get<HTMLSelectElement>(id);
        const value = saved[id];
        if (![...select.options].some((option) => option.value === value && !option.disabled)) continue;
        select.value = String(value);
        if (id === "format") populateVideoCodecs(codec, format.value);
      }
      keepAudio.checked = saved.audio !== false;
      separate.checked = saved.separate === true;
      copy.checked = saved.copy === true;
    },
  };
}

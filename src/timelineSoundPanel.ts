// Added audio in the timeline workspace: the Sound card, the sounds' lane under the
// clips, and the settings of the one that is picked. The timeline
// (src/timelineWorkflow.ts) owns the sounds, so they share its undo.
import { logger } from "./logger";
import { audiblePart, placeSound, soundRows, soundWave, trimSound, type SoundMedia, type TimelineSound } from "./timelineSound";
import type { TimelinePlayer } from "./timelinePlayer";
import type { ToolkitRoot } from "./toolkitCore";
import type { ClipStrip, StripBlock } from "./uiClipStrip";
import { bindTimeField, formatTimecode } from "./uiTimeline";

export interface TimelineSoundDeps {
  root: ToolkitRoot;
  strip: ClipStrip;
  player: TimelinePlayer;
  getSounds(): TimelineSound[];
  /** Volume of the clips' own sound, 0 to 1. */
  getClipVolume(): number;
  /** `push` is an undo step; `replace` continues the last one (a slider being dragged). */
  store(change: { sounds?: TimelineSound[]; volume?: number }, how: "push" | "replace"): void;
  /** Shows the picture at `time` while something is dragged there. */
  preview(time: number, text: string): void;
  /** A sound was picked (so nothing else should be). */
  onPick(): void;
}

const LANE = "sounds";

export function createTimelineSoundPanel(deps: TimelineSoundDeps) {
  const { root, strip, player } = deps;
  const get = <T extends HTMLElement>(id: string) => {
    const element = root.getElementById(`timeline-sound-${id}`);
    if (!element) throw new Error(`Missing timeline control #timeline-sound-${id}.`);
    return element as T;
  };
  const editor = get<HTMLElement>("editor");
  const list = get<HTMLElement>("list");
  const clipVolume = get<HTMLInputElement>("clip-volume");
  const volume = get<HTMLInputElement>("volume");
  const fades = { fadeIn: get<HTMLInputElement>("fade-in"), fadeOut: get<HTMLInputElement>("fade-out") };
  const waves = new WeakMap<SoundMedia, { path: string; width: number }>();
  /** The sounds in the lane; one that starts after the video's end is only in the card. */
  let shown: TimelineSound[] = [];
  let picked = -1;

  const selected = () => deps.getSounds().find((sound) => sound.id === picked);
  const change = (next: TimelineSound, how: "push" | "replace" = "push") =>
    deps.store({ sounds: deps.getSounds().map((sound) => (sound.id === next.id ? next : sound)) }, how);

  function pick(id: number) {
    picked = id;
    if (id >= 0) deps.onPick();
    update();
  }

  function remove(sound: TimelineSound | undefined) {
    if (sound) deps.store({ sounds: deps.getSounds().filter((other) => other !== sound) }, "push");
  }

  // --- Showing them ---

  const showStart = bindTimeField(get<HTMLInputElement>("at"), {
    onCommit(time) {
      const sound = selected();
      if (sound) change(placeSound(sound, time, player.getDuration()));
    },
  });

  function block(sound: TimelineSound, row: number): StripBlock {
    const duration = player.getDuration();
    const wave = waves.get(sound.media);
    return {
      text: sound.media.file.name,
      start: sound.at,
      end: Math.min(duration, sound.at + sound.end - sound.start),
      min: Math.max(0, sound.at - sound.start),
      max: Math.min(duration, sound.at + sound.media.duration - sound.start),
      row,
      moveMax: placeSound(sound, Infinity, duration).at,
      ...(wave ? { wave: { ...wave, at: sound.at - sound.start, length: sound.media.duration } } : {}),
    };
  }

  /** Shows the sounds after any change to them or to the clips. */
  function update() {
    const sounds = deps.getSounds();
    const duration = player.getDuration();
    const sound = selected();
    if (!sound) picked = -1;
    shown = sounds.filter((other) => audiblePart(other, duration));
    const rows = soundRows(shown);
    strip.setLane(LANE, shown.map((other, i) => block(other, rows[i])), shown.findIndex((other) => other.id === picked));

    while (list.children.length > sounds.length) list.lastElementChild!.remove();
    sounds.forEach((other, i) => {
      let chip = list.children[i];
      if (!chip) {
        chip = Object.assign(document.createElement("button"), { type: "button", className: "ui-chip" });
        chip.addEventListener("click", () => {
          const { id } = deps.getSounds()[i];
          pick(id === picked ? -1 : id);
        });
        list.append(chip);
      }
      chip.textContent = `${other.media.file.name}, ${shown.includes(other) ? `from ${formatTimecode(other.at, 1)}` : "after the end of the video"}`;
      chip.setAttribute("aria-pressed", String(other.id === picked));
    });
    editor.hidden = !sound;
    clipVolume.value = String(Math.round(deps.getClipVolume() * 100));
    if (!sound) return;
    get("name").textContent = sound.media.file.name;
    volume.value = String(Math.round(sound.volume * 100));
    showStart(sound.at);
    for (const side of ["fadeIn", "fadeOut"] as const) {
      const input = fades[side];
      if (Number(input.value) !== sound[side]) input.value = String(Math.round(sound[side] * 100) / 100);
    }
  }

  // --- Controls ---

  /** One undo step per slider drag. */
  function bindVolume(input: HTMLInputElement, store: (value: number, how: "push" | "replace") => void) {
    let dragging = false;
    input.addEventListener("input", () => {
      store(input.valueAsNumber / 100, dragging ? "replace" : "push");
      dragging = true;
    });
    input.addEventListener("change", () => { dragging = false; });
  }
  bindVolume(clipVolume, (value, how) => deps.store({ volume: value }, how));
  bindVolume(volume, (value, how) => {
    const sound = selected();
    if (sound) change({ ...sound, volume: value }, how);
  });
  for (const side of ["fadeIn", "fadeOut"] as const) {
    fades[side].addEventListener("change", () => {
      const sound = selected();
      if (!sound) return;
      const seconds = Math.min(sound.end - sound.start, Math.max(0, fades[side].valueAsNumber || 0));
      fades[side].value = String(Math.round(seconds * 100) / 100);
      if (seconds !== sound[side]) change({ ...sound, [side]: seconds });
    });
  }
  get("to-playhead").addEventListener("click", () => {
    const sound = selected();
    if (sound) change(placeSound(sound, player.getTime(), player.getDuration()));
  });
  get("delete").addEventListener("click", () => remove(selected()));
  get("done").addEventListener("click", () => pick(-1));

  return {
    update,
    /** Picks a sound by id; -1 closes the editor. */
    pick,
    close() { if (picked >= 0) pick(-1); },
    /** The lane's side of it, by index in the lane. */
    lane: {
      itemLabel: "Added audio",
      onSelect: (index: number) => pick(shown[index]?.id ?? -1),
      onDelete: (index: number) => remove(shown[index]),
      onTrim(index: number, edge: "start" | "end", time: number, final: boolean) {
        const sound = shown[index];
        if (!sound) return;
        if (!final) {
          deps.preview(edge === "end" ? time - 0.02 : time, `“${sound.media.file.name}” ${edge === "end" ? "ends" : "starts"} at ${formatTimecode(time)}`);
          return;
        }
        const was = block(sound, 0)[edge];
        if (Math.abs(time - was) > 1e-4) change(trimSound(sound, edge, time));
        void player.seek(player.getTime());
      },
      onMove(index: number, time: number, final: boolean) {
        const sound = shown[index];
        if (!sound) return;
        if (!final) {
          deps.preview(time, `“${sound.media.file.name}” starts at ${formatTimecode(time)}`);
          return;
        }
        if (Math.abs(time - sound.at) > 1e-4) {
          picked = sound.id;
          deps.onPick();
          change(placeSound(sound, time, player.getDuration()));
        }
        void player.seek(player.getTime());
      },
    },
    /** Reads the waveforms of newly opened files, one at a time. */
    async readWaves(media: SoundMedia[], signal: AbortSignal) {
      for (const one of media) {
        try {
          const wave = await soundWave(one, signal);
          if (signal.aborted) return;
          if (wave) waves.set(one, wave);
        } catch (error) {
          if (signal.aborted) return;
          logger.warn("Could not draw the waveform:", error);
        }
        // Not under a drag: the next update shows it then
        if (!strip.isHeld()) update();
      }
    },
    setLocked(on: boolean) {
      editor.inert = on;
      get<HTMLElement>("controls").inert = on;
    },
  };
}

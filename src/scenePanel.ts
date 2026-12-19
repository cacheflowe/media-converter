// "Scenes" panel in the video workspace: detect shot changes, then play,
// download or trim to any one scene from its row, or keep the ticked scenes as
// trim sections (the main export re-stitches them with every other setting)
// or download them as separate clips.
import { logger } from "./logger";
import {
  BufferTarget,
  Conversion,
  Output,
  type ConversionVideoOptions,
  type Input,
  type VideoCodec,
} from "mediabunny";
import { detectScenes, type Scene } from "./sceneDetect";
import { formatDuration, QUALITY_MAP, videoOutputSpec } from "./shared";
import type { TrimRange } from "./trimController";
import { privacyTags } from "./privacy";
import { uiIcon } from "./uiKit";
import { zipStore } from "./zip";
import { hasOutputFolder, saveFile, saveFiles } from "./outputFolder";

export type ScenePanelOptions = {
  getInput: () => Input | null;
  getFileName: () => string | null;
  media: HTMLVideoElement;
  /** Turns on Time Crop with these sections. */
  keepRanges: (ranges: TrimRange[]) => void;
  /** Container ("mp4" | "webm"), codec and quality (1–5) from the main output settings. */
  getOutputSettings: () => { container: string; codec: VideoCodec; quality: number };
};

export function createScenePanel(root: Document | ShadowRoot, opts: ScenePanelOptions) {
  const g = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id) as T | null;
    if (!el) throw new Error(`Missing scene panel element #${id}.`);
    return el;
  };
  const sensitivity = g<HTMLInputElement>("scene-sensitivity");
  const sensitivityHint = g<HTMLElement>("scene-sensitivity-hint");
  const minLength = g<HTMLSelectElement>("scene-min-length");
  const detectBtn = g<HTMLButtonElement>("scene-detect-btn");
  const cancelBtn = g<HTMLButtonElement>("scene-cancel-btn");
  const progress = g<HTMLProgressElement>("scene-progress");
  const status = g<HTMLElement>("scene-status");
  const results = g<HTMLElement>("scene-results");
  const list = g<HTMLOListElement>("scene-list");
  const selectAll = g<HTMLButtonElement>("scene-select-all");
  const selectNone = g<HTMLButtonElement>("scene-select-none");
  const keepBtn = g<HTMLButtonElement>("scene-keep-btn");
  const exportBtn = g<HTMLButtonElement>("scene-export-btn");

  let scenes: Scene[] = [];
  const selected = new Set<number>();
  let controller: AbortController | null = null;
  let stopPreviewAt: number | null = null;

  const fmt = (t: number) => formatDuration(t);
  const baseName = () => {
    const name = opts.getFileName() ?? "video";
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(0, dot) : name;
  };

  /** Section label for a scene ("scene03"), so per-section files keep the scene's number. */
  const sceneTag = (index: number) => `scene${String(index + 1).padStart(2, "0")}`;

  function selectedScenes() {
    return scenes.filter((_, i) => selected.has(i));
  }

  function updateActions() {
    const n = selected.size;
    keepBtn.disabled = n === 0 || controller !== null;
    exportBtn.disabled = n === 0 || controller !== null;
    keepBtn.textContent =
      n === scenes.length ? "Copy all scenes to trim" : `Copy ${n} scene${n === 1 ? "" : "s"} to trim`;
    exportBtn.innerHTML = `${uiIcon("download")}Download ${n} clip${n === 1 ? "" : "s"}${n > 1 ? " (ZIP)" : ""}`;
    // Per-scene Trim / Download wait while detecting or exporting
    for (const button of list.querySelectorAll<HTMLButtonElement>("button[data-idle-only]")) {
      button.disabled = controller !== null;
    }
  }

  const sceneLabel = (scene: Scene, index: number) => `scene ${index + 1} (${fmt(scene.start)} – ${fmt(scene.end)})`;

  function rowButton(icon: "play" | "scissors" | "download", label: string, aria: string, onClick: () => void, idleOnly = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary outline ui-btn-sm";
    button.innerHTML = `${uiIcon(icon)}${label}`;
    button.setAttribute("aria-label", aria);
    if (idleOnly) button.dataset.idleOnly = "";
    button.addEventListener("click", onClick);
    return button;
  }

  function render() {
    list.innerHTML = "";
    scenes.forEach((scene, i) => {
      const row = document.createElement("li");
      row.className = "ui-list-row";

      const label = document.createElement("label");
      label.className = "ui-list-main scene-pick";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = selected.has(i);
      box.addEventListener("change", () => {
        if (box.checked) selected.add(i);
        else selected.delete(i);
        updateActions();
      });
      scene.thumb.className = "scene-thumb";
      const text = document.createElement("span");
      text.className = "ui-list-text";
      text.innerHTML = `<strong>Scene ${i + 1}</strong><small>${fmt(scene.start)} – ${fmt(scene.end)} · ${(scene.end - scene.start).toFixed(1)} s</small>`;
      label.append(box, scene.thumb, text);

      const actions = document.createElement("div");
      actions.className = "ui-list-actions";
      actions.append(
        rowButton("play", "Play", `Play scene ${i + 1}`, () => {
          opts.media.currentTime = scene.start;
          stopPreviewAt = scene.end;
          void opts.media.play();
        }),
        rowButton("scissors", "Trim to scene", `Trim the video to scene ${i + 1}`, () => {
          opts.keepRanges([{ start: scene.start, end: scene.end, label: sceneTag(i) }]);
          status.textContent = `Time Crop now keeps only ${sceneLabel(scene, i)}. Export the video to save it with your other settings.`;
        }, true),
        rowButton("download", "Download", `Download scene ${i + 1} as a clip`, () => void exportScenes([{ scene, index: i }]), true),
      );

      row.append(label, actions);
      list.append(row);
    });
    updateActions();
  }

  opts.media.addEventListener("timeupdate", () => {
    if (stopPreviewAt !== null && opts.media.currentTime >= stopPreviewAt - 0.05) {
      opts.media.pause();
      stopPreviewAt = null;
    }
  });
  opts.media.addEventListener("pause", () => (stopPreviewAt = null));

  /** What a sensitivity level finds, in words (the presets it replaced sit at 25 / 45 / 65 / 80). */
  function describeSensitivity() {
    const level = Number(sensitivity.value);
    sensitivityHint.textContent =
      level < 35 ? "Low: hard cuts only."
      : level < 55 ? "Medium: clear cuts between shots."
      : level < 73 ? "High: similar-looking shots too."
      : level < 90 ? "Very high: subtle changes; may split moving shots."
      : "Maximum: lighting changes and camera moves split too; raise Shortest scene.";
  }
  sensitivity.addEventListener("input", describeSensitivity);
  describeSensitivity();

  function setBusy(busy: boolean) {
    detectBtn.disabled = busy;
    cancelBtn.hidden = !busy;
    progress.hidden = !busy;
    sensitivity.disabled = busy;
    minLength.disabled = busy;
    updateActions();
  }

  detectBtn.addEventListener("click", async () => {
    const input = opts.getInput();
    if (!input) return;
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      status.textContent = "This file has no video track.";
      return;
    }
    controller = new AbortController();
    setBusy(true);
    progress.removeAttribute("value");
    status.textContent = "Looking for scene changes…";
    const started = performance.now();
    try {
      scenes = await detectScenes(track, {
        sensitivity: Number(sensitivity.value),
        minLength: parseFloat(minLength.value) || 1,
        signal: controller.signal,
        onProgress: (f) => (progress.value = f),
      });
      selected.clear();
      scenes.forEach((_, i) => selected.add(i));
      status.textContent =
        scenes.length > 1
          ? `Found ${scenes.length} scenes in ${((performance.now() - started) / 1000).toFixed(1)} s.`
          : "No scene changes found. Try a higher sensitivity.";
      results.hidden = scenes.length === 0;
      logger.log(`Scene detection: ${scenes.length} scene(s) at ${scenes.map((s) => s.start.toFixed(2)).join(", ")} s.`);
    } catch (error: any) {
      if (error?.name === "AbortError") status.textContent = "Scene detection canceled.";
      else {
        logger.error("Scene detection failed:", error);
        status.textContent = `Scene detection failed: ${error?.message ?? error}`;
      }
    } finally {
      controller = null;
      setBusy(false);
      render();
    }
  });

  cancelBtn.addEventListener("click", () => controller?.abort());

  selectAll.addEventListener("click", () => {
    scenes.forEach((_, i) => selected.add(i));
    render();
  });
  selectNone.addEventListener("click", () => {
    selected.clear();
    render();
  });

  keepBtn.addEventListener("click", () => {
    const keep = selectedScenes();
    if (!keep.length) return;
    opts.keepRanges(keep.map((s) => ({ start: s.start, end: s.end, label: sceneTag(scenes.indexOf(s)) })));
    status.textContent = `Copied ${keep.length} scene${keep.length === 1 ? "" : "s"} to Time Crop, one section each. Adjust them there; exporting the video re-stitches them.`;
  });

  /** Encodes one scene with the main output format, codec and quality (no other edits). */
  async function encodeScene(input: Input, scene: Scene, signal: AbortSignal, onProgress: (f: number) => void) {
    const settings = opts.getOutputSettings();
    const spec = videoOutputSpec(settings.container);
    const output = new Output({ format: spec.format, target: new BufferTarget() });
    const video: ConversionVideoOptions = {
      forceTranscode: true,
      codec: settings.codec,
      bitrate: QUALITY_MAP[settings.quality] || QUALITY_MAP[3],
    };
    const conversion = await Conversion.init({
      input,
      output,
      video,
      trim: { start: scene.start, end: scene.end },
      tags: privacyTags(),
      showWarnings: false,
    });
    if (!conversion.isValid) throw new Error("This codec/format combination can't encode the clip.");
    conversion.onProgress = onProgress;
    const abort = () => void conversion.cancel();
    signal.addEventListener("abort", abort);
    try {
      await conversion.execute();
    } finally {
      signal.removeEventListener("abort", abort);
    }
    const buffer = (output.target as BufferTarget).buffer;
    if (!buffer) throw new Error("The clip came out empty.");
    return { data: new Uint8Array(buffer), mime: spec.mime, ext: spec.ext };
  }

  exportBtn.addEventListener("click", () =>
    void exportScenes(scenes.map((scene, index) => ({ scene, index })).filter((x) => selected.has(x.index))),
  );

  /** Encodes scenes as clips: one downloads as is, several as a ZIP (or as separate files into the output folder). */
  async function exportScenes(chosen: { scene: Scene; index: number }[]) {
    const input = opts.getInput();
    if (!input || !chosen.length || controller) return;
    controller = new AbortController();
    setBusy(true);
    progress.value = 0;
    const entries: { name: string; data: Uint8Array<ArrayBuffer>; mime: string }[] = [];
    try {
      for (let k = 0; k < chosen.length; k++) {
        const { scene, index } = chosen[k];
        status.textContent = `Encoding scene ${index + 1} (${k + 1} of ${chosen.length})…`;
        const clip = await encodeScene(input, scene, controller.signal, (f) => (progress.value = (k + f) / chosen.length));
        controller.signal.throwIfAborted();
        entries.push({ name: `${baseName()}_${sceneTag(index)}.${clip.ext}`, data: clip.data, mime: clip.mime });
      }
      const clips = entries.map(({ name, data, mime }) => ({ name, blob: new Blob([data], { type: mime }) }));
      const where =
        clips.length === 1 || hasOutputFolder()
          ? await saveFiles(clips)
          : await saveFile(zipStore(entries.map(({ name, data }) => ({ name, data }))), `${baseName()}_scenes.zip`);
      status.textContent = `${where === "folder" ? "Saved" : "Downloaded"} ${entries.length} clip${entries.length === 1 ? "" : "s"}.`;
    } catch (error: any) {
      if (controller.signal.aborted) status.textContent = "Clip export canceled.";
      else {
        logger.error("Scene clip export failed:", error);
        status.textContent = `Clip export failed: ${error?.message ?? error}`;
      }
    } finally {
      controller = null;
      setBusy(false);
    }
  }

  return {
    /** A new video was loaded: forget the old scenes. */
    reset() {
      controller?.abort();
      scenes = [];
      selected.clear();
      list.innerHTML = "";
      results.hidden = true;
      status.textContent = "";
      setBusy(false);
    },
  };
}

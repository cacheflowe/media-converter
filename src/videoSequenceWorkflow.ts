import { logger } from "./logger";
import type { VideoCodec } from "mediabunny";
import { formatBytes, formatDuration, populateVideoCodecs } from "./shared";
import { exportVideoSequence, inspectSequenceClip, sequenceDuration, type SequenceClip, type SequenceSettings } from "./videoSequence";
import type { ToolkitRoot } from "./toolkitCore";
import { uiButton } from "./uiKit";
import { createTimeline, setSecondsField } from "./uiTimeline";
import { loadFilmstripForFile } from "./timelineBackgrounds";

interface SequenceWorkflowOptions {
  root: ToolkitRoot;
  onBatch: (files: File[]) => void;
  onEdit: (file: File) => Promise<void>;
}

export function createVideoSequenceWorkflow(
  options: SequenceWorkflowOptions,
  services = { inspect: inspectSequenceClip, export: exportVideoSequence },
) {
  const get = <T extends HTMLElement>(id: string) => {
    const element = options.root.getElementById(`sequence-${id}`);
    if (!element) throw new Error(`Missing sequence control #sequence-${id}.`);
    return element as T;
  };
  const list = get<HTMLOListElement>("list");
  const filesInput = get<HTMLInputElement>("files");
  const clipFields = get<HTMLFieldSetElement>("clip-fields");
  const queueFields = get<HTMLFieldSetElement>("queue-fields");
  const settingsFields = get<HTMLFieldSetElement>("settings");
  const preview = get<HTMLVideoElement>("preview");
  const previewStatus = get<HTMLElement>("preview-status");
  const previewButton = get<HTMLButtonElement>("play");
  const startAtPlayhead = get<HTMLButtonElement>("set-start");
  const endAtPlayhead = get<HTMLButtonElement>("set-end");
  const clipName = get<HTMLElement>("clip-name");
  const start = get<HTMLInputElement>("start");
  const end = get<HTMLInputElement>("end");
  const format = get<HTMLSelectElement>("format");
  const codec = get<HTMLSelectElement>("codec");
  const size = get<HTMLSelectElement>("size");
  const fps = get<HTMLSelectElement>("fps");
  const quality = get<HTMLSelectElement>("quality");
  const keepAudio = get<HTMLInputElement>("audio");
  const summary = get<HTMLElement>("summary");
  const dimensions = get<HTMLElement>("dimensions");
  const status = get<HTMLElement>("status");
  const exportButton = get<HTMLButtonElement>("export");
  const cancelButton = get<HTMLButtonElement>("cancel");
  const progress = get<HTMLProgressElement>("progress");
  const result = get<HTMLElement>("result");
  const outputVideo = get<HTMLVideoElement>("output");
  const download = get<HTMLAnchorElement>("download");
  const resultInfo = get<HTMLElement>("result-info");
  let clips: SequenceClip[] = [];
  let selected: SequenceClip | null = null;
  let loading: AbortController | null = null;
  let exporting: AbortController | null = null;
  let previewUrl: string | null = null;
  let resultUrl: string | null = null;
  let exported: File | null = null;
  let trimmedPlayback = false;

  // Visual trim on the shared timeline, kept in sync with the exact start/end fields
  let filmstripAbort: AbortController | null = null;
  const timeline = createTimeline({
    label: "Clip trim",
    minLength: 0.05,
    fineStep: () => 1 / 30,
    onInput: ({ ranges }) => {
      setSecondsField(start, ranges[0].start);
      setSecondsField(end, ranges[0].end);
    },
    onSeek: (time) => {
      if (!selected || preview.readyState < 1) return;
      preview.pause();
      preview.currentTime = time;
    },
  });
  get<HTMLElement>("timeline").append(timeline.element);
  const syncTimeline = () => {
    if (selected && selected.end > selected.start) timeline.setRanges([{ start: selected.start, end: selected.end }], 0);
  };

  function message(text: string, error = false) {
    status.textContent = text;
    status.classList.toggle("sequence-error", error);
  }

  function report(error: unknown) {
    logger.error("Video sequence failed:", error);
    message(error instanceof Error ? error.message : String(error), true);
  }

  function invalidateResult() {
    outputVideo.pause();
    outputVideo.removeAttribute("src");
    outputVideo.load();
    download.removeAttribute("href");
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
    exported = null;
    result.hidden = true;
  }

  function outputSettings(): SequenceSettings {
    const fixed = size.value === "first" ? null : size.value.split("x").map(Number);
    return {
      container: format.value === "webm" ? "webm" : "mp4",
      codec: codec.value as VideoCodec,
      width: fixed?.[0] ?? Math.max(2, Math.round((clips[0]?.width ?? 0) / 2) * 2),
      height: fixed?.[1] ?? Math.max(2, Math.round((clips[0]?.height ?? 0) / 2) * 2),
      frameRate: Number(fps.value),
      quality: Number(quality.value),
      keepAudio: keepAudio.checked,
    };
  }

  function sync() {
    const busy = !!loading || !!exporting;
    queueFields.disabled = settingsFields.disabled = busy;
    clipFields.disabled = busy || !selected;
    const previewReady = !!selected && preview.readyState >= 1 && !preview.error;
    startAtPlayhead.disabled = endAtPlayhead.disabled = busy || !previewReady;
    previewButton.disabled = busy || !previewReady || !selected
      || selected.start < selected.firstTimestamp || selected.end > selected.duration
      || !(selected.end - selected.start >= 0.001);
    cancelButton.hidden = !busy;
    progress.hidden = !busy;
    exportButton.disabled = busy || !clips.length;
    let total = 0;
    if (clips.length) {
      try {
        total = sequenceDuration(clips);
      } catch (error) {
        exportButton.disabled = true;
        if (!busy) message(error instanceof Error ? error.message : String(error), true);
      }
    }
    summary.textContent = `${clips.length} clip${clips.length === 1 ? "" : "s"} - ${formatDuration(total)} total`;
    const settings = outputSettings();
    dimensions.textContent = clips.length
      ? `${settings.width} x ${settings.height}, ${settings.frameRate} fps. Other aspect ratios fit inside black bars.`
      : "Output size follows the first clip unless a preset is selected.";
    list.querySelectorAll<HTMLElement>(".sequence-clip-duration").forEach((label, index) => {
      const clip = clips[index];
      label.textContent = Number.isFinite(clip.end - clip.start) && clip.end > clip.start
        ? `${formatDuration(clip.end - clip.start)} kept / ${formatDuration(clip.duration - clip.firstTimestamp)} source`
        : "Invalid trim";
    });
  }

  function selectClip(clip: SequenceClip | null) {
    preview.pause();
    trimmedPlayback = false;
    preview.removeAttribute("src");
    preview.load();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    selected = clip;
    previewStatus.hidden = true;
    previewStatus.textContent = "";
    preview.hidden = !clip;
    clipName.textContent = clip?.file.name ?? "Select a clip to preview and trim.";
    if (clip) {
      start.min = end.min = String(clip.firstTimestamp);
      start.max = end.max = String(clip.duration);
      start.value = String(clip.start);
      end.value = String(clip.end);
      previewUrl = URL.createObjectURL(clip.file);
      preview.src = previewUrl;
      timeline.setDuration(clip.duration);
      syncTimeline();
      timeline.setPlayhead(clip.start);
    } else {
      start.value = end.value = "";
      timeline.setDuration(0);
    }
    timeline.setBackground(null);
    filmstripAbort?.abort();
    if (clip) {
      const controller = (filmstripAbort = new AbortController());
      void loadFilmstripForFile(clip.file, controller.signal).then((paint) => {
        if (!controller.signal.aborted && paint && selected === clip) timeline.setBackground(paint);
      });
    }
    renderList();
  }

  function renderList() {
    list.replaceChildren(...clips.map((clip, index) => {
      const row = document.createElement("li");
      row.className = "sequence-clip";
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "sequence-choose outline secondary";
      choose.setAttribute("aria-current", String(clip === selected));
      const thumbnail = document.createElement("img");
      thumbnail.src = clip.thumbnail;
      thumbnail.alt = "";
      const label = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = `${index + 1}. ${clip.file.name}`;
      const duration = document.createElement("small");
      duration.className = "sequence-clip-duration";
      label.append(name, duration);
      choose.append(thumbnail, label);
      choose.addEventListener("click", () => selectClip(clip));
      const actions = document.createElement("div");
      actions.className = "ui-toolbar ui-toolbar--compact";
      for (const [action, title, disabled] of [
        ["up", "Move up", index === 0], ["down", "Move down", index === clips.length - 1], ["remove", "Remove", false],
      ] as const) {
        const button = uiButton(title, () => {
          invalidateResult();
          if (action === "remove") {
            clips.splice(index, 1);
            if (selected === clip) selectClip(clips[Math.min(index, clips.length - 1)] ?? null);
            clip.input.dispose();
          } else {
            const next = index + (action === "up" ? -1 : 1);
            [clips[index], clips[next]] = [clips[next], clips[index]];
          }
          message("Sequence updated. Export again to apply changes.");
          renderList();
        }, "outline secondary");
        button.dataset.action = action;
        button.setAttribute("aria-label", `${title}: ${clip.file.name}`);
        button.disabled = disabled;
        actions.append(button);
      }
      row.append(choose, actions);
      return row;
    }));
    sync();
  }

  async function addClips(files: File[]) {
    if (!files.length || loading || exporting) return;
    const controller = new AbortController();
    loading = controller;
    const staged: SequenceClip[] = [];
    progress.removeAttribute("value");
    sync();
    try {
      for (const [index, file] of files.entries()) {
        message(`Reading clip ${index + 1}/${files.length}: ${file.name}`);
        const clip = await services.inspect(file, controller.signal);
        staged.push(clip);
        controller.signal.throwIfAborted();
      }
      invalidateResult();
      clips.push(...staged);
      staged.length = 0;
      if (!selected) selectClip(clips[0]);
      else renderList();
      message("Clips ready. Set the order and trim each clip, then export.");
    } catch (error) {
      if (loading === controller) {
        if (controller.signal.aborted) message("Clip import canceled. Existing clips are unchanged.");
        else report(error);
      }
    } finally {
      staged.forEach(clip => clip.input.dispose());
      if (loading === controller) {
        loading = null;
        filesInput.value = "";
        sync();
      }
    }
  }

  get<HTMLButtonElement>("add").addEventListener("click", () => filesInput.click());
  filesInput.addEventListener("change", () => { void addClips(Array.from(filesInput.files ?? [])); });
  get<HTMLButtonElement>("batch").addEventListener("click", () => options.onBatch(clips.map(clip => clip.file)));
  [start, end].forEach(input => input.addEventListener("input", () => {
    if (!selected) return;
    preview.pause();
    selected.start = start.valueAsNumber;
    selected.end = end.valueAsNumber;
    syncTimeline();
    invalidateResult();
    message("Trim updated. Export again to apply changes.");
    sync();
  }));
  for (const [id, input] of [["set-start", start], ["set-end", end]] as const) {
    get<HTMLButtonElement>(id).addEventListener("click", () => {
      input.value = String(preview.currentTime);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  preview.addEventListener("loadedmetadata", () => {
    if (selected) preview.currentTime = Number.isFinite(selected.start) ? selected.start : selected.firstTimestamp;
    previewStatus.hidden = true;
    sync();
  });
  for (const event of ["timeupdate", "seeked"]) {
    preview.addEventListener(event, () => timeline.setPlayhead(preview.currentTime));
  }
  preview.addEventListener("timeupdate", () => {
    if (trimmedPlayback && selected && preview.currentTime >= selected.end) preview.pause();
  });
  preview.addEventListener("pause", () => { trimmedPlayback = false; });
  preview.addEventListener("error", () => {
    if (!selected || !preview.error) return;
    logger.error("Clip preview failed:", preview.error);
    previewStatus.textContent = "This browser cannot play this preview. You can still enter trim times and export.";
    previewStatus.hidden = false;
    sync();
  });
  previewButton.addEventListener("click", () => {
    if (!selected) return;
    try {
      sequenceDuration([selected]);
      preview.pause();
      preview.currentTime = selected.start;
      trimmedPlayback = true;
      void preview.play().catch(report);
    } catch (error) {
      report(error);
    }
  });
  format.addEventListener("change", () => populateVideoCodecs(codec, format.value));
  ["input", "change"].forEach(event => settingsFields.addEventListener(event, () => {
    invalidateResult();
    message("Output settings updated. Export again to apply changes.");
    sync();
  }));
  cancelButton.addEventListener("click", () => {
    loading?.abort();
    exporting?.abort();
    message("Canceling...");
  });
  exportButton.addEventListener("click", async () => {
    if (loading || exporting) return;
    const controller = new AbortController();
    exporting = controller;
    preview.pause();
    invalidateResult();
    progress.value = 0;
    sync();
    try {
      const file = await services.export(clips.map(clip => ({ ...clip })), outputSettings(), controller.signal, (fraction, text) => {
        if (controller.signal.aborted) return;
        progress.value = fraction;
        message(`${text} (${Math.round(fraction * 100)}%)`);
      });
      controller.signal.throwIfAborted();
      exported = file;
      resultUrl = URL.createObjectURL(file);
      outputVideo.src = download.href = resultUrl;
      download.download = file.name;
      resultInfo.textContent = `${file.name} - ${formatBytes(file.size)}`;
      result.hidden = false;
      message("Joined video ready. Download it, or open it in the editor for narration, captions, and other edits.");
    } catch (error) {
      if (exporting === controller) {
        if (controller.signal.aborted) message("Joining canceled. Clips and trims are unchanged.");
        else report(error);
      }
    } finally {
      if (exporting === controller) {
        exporting = null;
        sync();
      }
    }
  });
  const editButton = get<HTMLButtonElement>("edit");
  editButton.addEventListener("click", async () => {
    if (!exported) return;
    editButton.disabled = true;
    try {
      await options.onEdit(exported);
    } catch (error) {
      report(error);
    } finally {
      editButton.disabled = false;
    }
  });

  function dispose() {
    loading?.abort();
    exporting?.abort();
    loading = exporting = null;
    selectClip(null);
    clips.forEach(clip => clip.input.dispose());
    clips = [];
    invalidateResult();
    filesInput.value = "";
    message("");
    renderList();
  }
  sync();

  return {
    async start(files: File[]) {
      dispose();
      await addClips(files);
    },
    dispose,
  };
}

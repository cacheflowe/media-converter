import { logger } from "./logger";
import { ALL_FORMATS, BlobSource, Input } from "mediabunny";
import {
  decodeMixAudio,
  renderAudioMix,
  sourceTimeToMixTime,
  type AudioMixSettings,
  type VideoAudioTimeline,
} from "./audioMix";
import type { ToolkitRoot } from "./toolkitCore";
import { createVideoNarration } from "./videoNarration";
import { createTimeline, setSecondsField } from "./uiTimeline";
import { peaksFromBuffer, waveformPaint } from "./timelineBackgrounds";

interface VideoAudioPanelOptions {
  video: HTMLVideoElement;
  getTimeline: () => VideoAudioTimeline;
  onChange: () => void;
}

export function createVideoAudioPanel(root: ToolkitRoot, options: VideoAudioPanelOptions) {
  function element<T extends HTMLElement>(id: string) {
    const el = root.querySelector<T>(`#${id}`);
    if (!el) throw new Error(`Missing audio editing control #${id}.`);
    return el;
  }
  const fieldset = element<HTMLFieldSetElement>("video-audio-fields");
  const fileInput = element<HTMLInputElement>("video-audio-file");
  const enabled = element<HTMLInputElement>("video-audio-enable");
  const controls = element<HTMLDivElement>("video-audio-controls");
  const mode = element<HTMLSelectElement>("video-audio-mode");
  const originalRow = element<HTMLLabelElement>("video-audio-original-row");
  const originalVolume = element<HTMLInputElement>("video-audio-original-volume");
  const addedVolume = element<HTMLInputElement>("video-audio-added-volume");
  const trimStart = element<HTMLInputElement>("video-audio-trim-start");
  const trimEnd = element<HTMLInputElement>("video-audio-trim-end");
  const offset = element<HTMLInputElement>("video-audio-offset");
  const fadeIn = element<HTMLInputElement>("video-audio-fade-in");
  const fadeOut = element<HTMLInputElement>("video-audio-fade-out");
  const status = element<HTMLParagraphElement>("video-audio-status");
  const previewButton = element<HTMLButtonElement>("video-audio-preview-button");
  const removeButton = element<HTMLButtonElement>("video-audio-remove");
  const cancelButton = element<HTMLButtonElement>("video-audio-cancel");
  const previewContainer = element<HTMLDivElement>("video-audio-preview");
  const fileLabel = element<HTMLParagraphElement>("video-audio-name");
  let added: AudioBuffer | null = null;

  // Visual trim of the added audio (waveform), kept in sync with the exact fields
  const timeline = createTimeline({
    label: "Added audio trim",
    playhead: false,
    onInput: ({ ranges }) => {
      setSecondsField(trimStart, ranges[0].start);
      setSecondsField(trimEnd, ranges[0].end);
    },
  });
  element<HTMLDivElement>("video-audio-timeline").append(timeline.element);
  const syncTimeline = () => {
    const s = trimStart.valueAsNumber;
    const e = trimEnd.valueAsNumber;
    if (added && Number.isFinite(s) && Number.isFinite(e) && e > s) timeline.setRanges([{ start: s, end: e }], 0);
  };
  [trimStart, trimEnd].forEach((input) => input.addEventListener("input", syncTimeline));
  let loadAbort: AbortController | null = null;
  let previewAbort: AbortController | null = null;
  let exporting = false;
  let closePreview: (() => void) | null = null;
  const narration = createVideoNarration(root, {
    video: options.video,
    getTimeline: options.getTimeline,
    onRecorded: (buffer, placement) => {
      invalidatePreview();
      if (!added) mode.value = "mix";
      setAddedAudio(buffer, "Recorded narration", placement);
      message("Narration ready. Adjust the levels, then prepare a mix preview.");
    },
    onChange: () => {
      if (narration.isBusy()) invalidatePreview();
      sync();
      options.onChange();
    },
  });

  function message(text: string, error = false) {
    status.textContent = text;
    status.classList.toggle("audio-mix-error", error);
  }

  function report(error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    logger.error("Video audio editing failed:", error);
    message(error instanceof Error ? error.message : String(error), true);
  }

  function sync() {
    controls.hidden = !added;
    fieldset.disabled = exporting || !!loadAbort || narration.isBusy();
    previewButton.disabled = !added || !enabled.checked || !!previewAbort;
    cancelButton.hidden = !loadAbort && !previewAbort;
    originalRow.hidden = mode.value !== "mix";
    [mode, originalVolume, addedVolume, trimStart, trimEnd, offset, fadeIn, fadeOut].forEach((input) => {
      input.disabled = !added || !enabled.checked;
    });
    element<HTMLOutputElement>("video-audio-original-value").value = `${originalVolume.value}%`;
    element<HTMLOutputElement>("video-audio-added-value").value = `${addedVolume.value}%`;
  }

  function invalidatePreview() {
    const hadPreview = !!closePreview || !!previewAbort;
    previewAbort?.abort();
    previewAbort = null;
    closePreview?.();
    closePreview = null;
    previewContainer.replaceChildren();
    if (hadPreview) message("Settings changed. Prepare the mix preview again.");
    sync();
  }

  function reset() {
    narration.reset();
    loadAbort?.abort();
    loadAbort = null;
    invalidatePreview();
    added = null;
    enabled.checked = false;
    fileInput.value = "";
    mode.value = "replace";
    originalVolume.value = addedVolume.value = "100";
    trimStart.value = offset.value = fadeIn.value = fadeOut.value = "0";
    trimEnd.value = "";
    timeline.setDuration(0);
    timeline.setBackground(null);
    fileLabel.textContent = "";
    message("");
    sync();
    options.onChange();
  }

  function settings(): AudioMixSettings {
    return {
      mode: mode.value === "mix" ? "mix" : "replace",
      originalVolume: originalVolume.valueAsNumber / 100,
      addedVolume: addedVolume.valueAsNumber / 100,
      trimStart: trimStart.valueAsNumber,
      trimEnd: trimEnd.valueAsNumber,
      offset: offset.valueAsNumber,
      fadeIn: fadeIn.valueAsNumber,
      fadeOut: fadeOut.valueAsNumber,
    };
  }

  function setAddedAudio(buffer: AudioBuffer, name: string, placement = 0) {
    added = buffer;
    trimStart.value = fadeIn.value = fadeOut.value = "0";
    offset.value = String(placement);
    trimEnd.value = String(buffer.duration);
    trimStart.max = trimEnd.max = String(buffer.duration);
    enabled.checked = true;
    fileLabel.textContent = `${name} - ${buffer.duration.toFixed(2)}s`;
    timeline.setDuration(buffer.duration);
    syncTimeline();
    timeline.setBackground(waveformPaint(peaksFromBuffer(buffer), undefined, buffer.duration));
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    narration.cancel();
    invalidatePreview();
    added = null;
    enabled.checked = false;
    fileLabel.textContent = "";
    const controller = new AbortController();
    loadAbort?.abort();
    loadAbort = controller;
    narration.setDisabled(true);
    sync();
    options.onChange();
    message("Preparing imported audio...");
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    try {
      const buffer = await decodeMixAudio(input, controller.signal);
      controller.signal.throwIfAborted();
      setAddedAudio(buffer, file.name);
      message("Audio ready. Adjust its placement, then prepare a mix preview.");
    } catch (error) {
      if (!controller.signal.aborted) report(error);
      if (loadAbort === controller) fileInput.value = "";
    } finally {
      input.dispose();
      if (loadAbort === controller) loadAbort = null;
      narration.setDisabled(exporting || !!loadAbort);
      sync();
      options.onChange();
    }
  });

  const inputs = [enabled, mode, originalVolume, addedVolume, trimStart, trimEnd, offset, fadeIn, fadeOut];
  inputs.forEach((input) => input.addEventListener("input", () => {
    invalidatePreview();
    options.onChange();
  }));
  removeButton.addEventListener("click", reset);
  cancelButton.addEventListener("click", () => {
    loadAbort?.abort();
    invalidatePreview();
    message("Audio preparation canceled.");
  });

  async function prepare(signal: AbortSignal, onStatus: (text: string) => void) {
    if (loadAbort || narration.isBusy()) throw new Error("Finish audio loading or narration recording first.");
    if (!added || !enabled.checked) throw new Error("Import and enable an audio file first.");
    return renderAudioMix(added, settings(), options.getTimeline(), signal, onStatus);
  }

  previewButton.addEventListener("click", async () => {
    invalidatePreview();
    options.video.pause();
    const controller = new AbortController();
    previewAbort = controller;
    const timeline = options.getTimeline();
    sync();
    try {
      const result = await prepare(controller.signal, message);
      controller.signal.throwIfAborted();
      closePreview = createMixPreview(previewContainer, options.video, result.buffer, timeline, report);
      message(result.clipped
        ? "Mix clips at these volumes. Lower the levels, then preview again."
        : "Mix ready. Press Play below. Visual effects are applied on export.");
    } catch (error) {
      if (!controller.signal.aborted) report(error);
    } finally {
      if (previewAbort === controller) previewAbort = null;
      sync();
    }
  });
  sync();

  return {
    isEnabled: () => !!added && enabled.checked,
    isLoading: () => !!loadAbort || narration.isBusy(),
    getCaptionAudio: () => added && enabled.checked ? { buffer: added, settings: settings() } : null,
    prepare,
    reset,
    invalidatePreview,
    invalidateTimeline() {
      narration.cancel("Narration discarded because the video settings changed. Existing added audio is unchanged.");
      narration.refresh();
      invalidatePreview();
    },
    setExporting(value: boolean) {
      exporting = value;
      narration.setDisabled(value || !!loadAbort);
      if (value) invalidatePreview();
      sync();
    },
  };
}

function createMixPreview(
  container: HTMLElement,
  original: HTMLVideoElement,
  buffer: AudioBuffer,
  timeline: VideoAudioTimeline,
  onError: (error: unknown) => void,
) {
  const video = document.createElement("video");
  video.controls = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.src = original.src;
  video.setAttribute("aria-label", "Video with added audio preview");
  container.append(video);
  const ranges = timeline.ranges;
  const end = ranges ? ranges[ranges.length - 1].end : timeline.duration * timeline.speed;
  const start = ranges?.[0].start ?? 0;
  let context: AudioContext | null = null;
  let gain: GainNode | null = null;
  let source: AudioBufferSourceNode | null = null;
  let audioStart = 0;
  let mixStart = 0;
  let animation = 0;
  let disposed = false;
  let waiting = false;
  let starting = false;

  function stopAudio() {
    source?.stop();
    source?.disconnect();
    source = null;
  }

  async function startAudio() {
    if (starting || disposed || video.paused || video.seeking || waiting) return;
    starting = true;
    try {
      if (!context) {
        context = new AudioContext();
        const nativeAudio = context.createMediaElementSource(video);
        const silent = context.createGain();
        silent.gain.value = 0;
        nativeAudio.connect(silent).connect(context.destination);
        gain = context.createGain();
        gain.connect(context.destination);
      }
      await context.resume();
      if (disposed || video.paused || video.seeking || waiting) return;
      const time = sourceTimeToMixTime(video.currentTime, timeline);
      if (time === null || time >= buffer.duration) return;
      stopAudio();
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(gain!);
      gain!.gain.value = video.muted ? 0 : video.volume;
      mixStart = Math.max(0, time);
      audioStart = context.currentTime;
      source.start(0, mixStart);
    } catch (error) {
      if (!disposed) {
        video.pause();
        onError(error);
      }
    } finally {
      starting = false;
    }
  }

  function tick() {
    if (disposed) return;
    if (!video.paused && !video.seeking) {
      const time = video.currentTime;
      if (time >= end) {
        video.pause();
      } else if (ranges && sourceTimeToMixTime(time, timeline) === null) {
        const next = ranges.find((range) => range.start > time);
        if (next) video.currentTime = next.start;
      } else if (!waiting) {
        const expected = sourceTimeToMixTime(time, timeline);
        if (!source || (context && expected !== null
          && Math.abs(mixStart + context.currentTime - audioStart - expected) > 0.1)) void startAudio();
      }
    }
    animation = requestAnimationFrame(tick);
  }
  video.addEventListener("loadedmetadata", () => {
    video.currentTime = start;
    video.playbackRate = timeline.speed;
  });
  video.addEventListener("play", () => {
    original.pause();
    if (video.currentTime >= end) video.currentTime = start;
    void startAudio();
  });
  video.addEventListener("playing", () => { waiting = false; void startAudio(); });
  video.addEventListener("waiting", () => { waiting = true; stopAudio(); });
  video.addEventListener("pause", stopAudio);
  video.addEventListener("ended", stopAudio);
  video.addEventListener("seeking", stopAudio);
  video.addEventListener("seeked", () => {
    if (video.currentTime < start) video.currentTime = start;
    void startAudio();
  });
  video.addEventListener("volumechange", () => {
    if (gain) gain.gain.value = video.muted ? 0 : video.volume;
  });
  video.addEventListener("ratechange", () => { video.playbackRate = timeline.speed; });
  video.addEventListener("error", () => {
    if (disposed) return;
    video.pause();
    onError(new Error("This browser cannot play the source video for an audio preview."));
  });
  const pausePreview = () => video.pause();
  original.addEventListener("play", pausePreview);
  animation = requestAnimationFrame(tick);
  return () => {
    disposed = true;
    original.removeEventListener("play", pausePreview);
    cancelAnimationFrame(animation);
    video.pause();
    stopAudio();
    if (context) void context.close().catch((error: unknown) => logger.error("Audio preview cleanup failed:", error));
    video.removeAttribute("src");
    video.load();
    video.remove();
  };
}

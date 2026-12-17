import { logger } from "./logger";
import { ALL_FORMATS, AudioSample, BlobSource, BufferTarget, Input, MediaStreamAudioTrackSource, Output, WavOutputFormat } from "mediabunny";
import { decodeMixAudio, sourceTimeToMixTime, type VideoAudioTimeline } from "./audioMix";
import { closeAudioSource, createDevicePicker, deviceConstraint, startLevelMeter, VOICE_AUDIO } from "./capturePreview";
import { formatDuration } from "./shared";
import { createTimeline } from "./uiTimeline";
import type { ToolkitRoot } from "./toolkitCore";

interface NarrationOptions {
  video: HTMLVideoElement;
  getTimeline: () => VideoAudioTimeline;
  onRecorded: (buffer: AudioBuffer, offset: number) => void;
  onChange: () => void;
}

interface Take {
  controller: AbortController;
  phase: "starting" | "recording" | "finishing";
  stream: MediaStream | null;
  output: Output;
  target: BufferTarget;
  source: MediaStreamAudioTrackSource | null;
  video: HTMLVideoElement;
  timer: number;
  animation: number;
  stopMeter: (() => void) | null;
  offset: number;
}

function waitForMedia(video: HTMLVideoElement, event: "loadedmetadata" | "seeked", signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener(event, ready);
      video.removeEventListener("error", error);
      signal.removeEventListener("abort", abort);
    };
    const ready = () => { cleanup(); resolve(); };
    const error = () => { cleanup(); reject(new Error("This browser cannot play the video for narration.")); };
    const abort = () => { cleanup(); reject(signal.reason); };
    video.addEventListener(event, ready, { once: true });
    video.addEventListener("error", error, { once: true });
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

export function createVideoNarration(root: ToolkitRoot, options: NarrationOptions) {
  function element<T extends HTMLElement>(id: string) {
    const el = root.querySelector<T>(`#video-narration-${id}`);
    if (!el) throw new Error(`Missing narration control #video-narration-${id}.`);
    return el;
  }
  const recordButton = element<HTMLButtonElement>("record");
  const stopButton = element<HTMLButtonElement>("stop");
  const discardButton = element<HTMLButtonElement>("discard");
  const mic = element<HTMLInputElement>("mic");
  const device = element<HTMLSelectElement>("device");
  const deviceRow = element<HTMLDivElement>("device-row");
  const level = element<HTMLSpanElement>("level");
  const preview = element<HTMLDivElement>("preview");
  const status = element<HTMLParagraphElement>("status");
  const progress = element<HTMLDivElement>("progress");
  const elapsedLabel = element<HTMLElement>("elapsed-label");
  const elapsed = element<HTMLOutputElement>("elapsed");
  const left = element<HTMLOutputElement>("left");
  let active: Take | null = null;

  // Read-only timeline of the edited video: the part a take covers, and the
  // playhead (where it starts, then where the recording is)
  const ENDING_SECONDS = 5;
  const progressTimeline = createTimeline({ label: "Narration", editable: false, scrubbable: false, zoomable: false });
  element<HTMLDivElement>("timeline").append(progressTimeline.element);
  function showProgress(position: number, from: number, duration: number, recording: boolean) {
    progress.hidden = false;
    if (progressTimeline.getDuration() !== duration) progressTimeline.setDuration(duration);
    progressTimeline.setRanges([{ start: from, end: duration }], 0);
    progressTimeline.setPlayhead(position);
    elapsedLabel.textContent = recording ? "Recorded" : "Starts at";
    elapsed.textContent = formatDuration(recording ? Math.max(0, position - from) : from);
    const remaining = Math.max(0, duration - position);
    left.textContent = formatDuration(remaining);
    progress.classList.toggle("is-ending", recording && remaining <= ENDING_SECONDS);
  }

  /** Where a take would start (source time), where it ends, and its offset in the edited video. */
  function plan() {
    const timeline = options.getTimeline();
    if (!options.video.src || !Number.isFinite(timeline.duration) || timeline.duration <= 0) {
      throw new Error("Load a video with a playable duration before recording narration.");
    }
    let start = options.video.currentTime;
    const ranges = timeline.ranges;
    const end = ranges ? ranges[ranges.length - 1].end : timeline.duration * timeline.speed;
    if (ranges && !ranges.some((range) => start >= range.start && start < range.end)) {
      start = (ranges.find((range) => range.start > start) ?? ranges[0]).start;
    } else if (start >= end) {
      start = 0;
    }
    const offset = sourceTimeToMixTime(start, timeline);
    if (offset === null || offset < 0 || offset >= timeline.duration) {
      throw new Error("Place the playhead inside a kept video section before recording.");
    }
    return { timeline, ranges, start, end, offset };
  }

  /** While idle: where a take would start from the player's position, and how long it can run. */
  function showIdle() {
    if (active) return;
    try {
      const { offset, timeline } = plan();
      showProgress(offset, offset, timeline.duration, false);
    } catch {
      progress.hidden = true;
    }
  }
  for (const event of ["timeupdate", "seeked", "loadedmetadata", "emptied"]) options.video.addEventListener(event, showIdle);
  let disabled = false;
  let stopPreviewMeter: (() => void) | null = null;
  const supported = !!navigator.mediaDevices?.getUserMedia;

  function message(text: string, error = false) {
    status.textContent = text;
    status.classList.toggle("audio-mix-error", error);
  }

  function report(error: unknown) {
    logger.error("Narration recording failed:", error);
    message(error instanceof DOMException && error.name === "NotAllowedError"
      ? "Microphone access was blocked. Allow microphone access to record narration."
      : error instanceof Error ? error.message : String(error), true);
  }

  const picker = supported ? createDevicePicker({
    kind: "audioinput",
    checkbox: mic,
    select: device,
    wrap: deviceRow,
    constraints: (deviceId) => ({ audio: { ...VOICE_AUDIO, deviceId } }),
    storageKey: "mb-narration-mic",
    onStream: (stream) => {
      stopPreviewMeter?.();
      stopPreviewMeter = stream ? startLevelMeter(stream, level) : null;
    },
    onError: (text) => {
      logger.error("Narration microphone:", text);
      message(text, true);
      mic.checked = false;
      picker?.release();
      deviceRow.style.display = "none";
    },
  }) : null;

  function releasePreview() {
    picker?.release();
    mic.checked = false;
    deviceRow.style.display = "none";
  }

  function sync(notify = true) {
    recordButton.disabled = disabled || !supported || !!active;
    mic.disabled = disabled || !supported || !!active;
    device.disabled = disabled || !!active;
    stopButton.hidden = active?.phase !== "recording";
    discardButton.hidden = !active;
    deviceRow.style.display = mic.checked || active?.phase === "recording" ? "" : "none";
    if (notify) options.onChange();
  }

  function release(take: Take) {
    clearInterval(take.timer);
    cancelAnimationFrame(take.animation);
    take.source?.pause();
    take.stopMeter?.();
    take.stopMeter = null;
    take.stream?.getTracks().forEach((track) => track.stop());
    take.video.pause();
    take.video.removeAttribute("src");
    take.video.load();
    take.video.remove();
  }

  async function cleanup(take: Take) {
    release(take);
    try {
      if (take.output.state !== "finalized" && take.output.state !== "canceled") await take.output.cancel();
    } finally {
      closeAudioSource(take.source);
      if (active === take) {
        active = null;
        sync();
      }
      showIdle();
    }
  }

  async function finish(take: Take, keep: boolean, reason = "") {
    if (take.phase !== "recording") return;
    take.phase = "finishing";
    release(take);
    sync();
    if (keep) message("Preparing recorded narration...");
    try {
      if (!keep) return;
      await take.output.finalize();
      take.controller.signal.throwIfAborted();
      if (!take.target.buffer) throw new Error("No narration was recorded. Try a longer take.");
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(new Blob([take.target.buffer])) });
      try {
        const buffer = await decodeMixAudio(input, take.controller.signal);
        take.controller.signal.throwIfAborted();
        options.onRecorded(buffer, take.offset);
        message(`Narration ready (${buffer.duration.toFixed(2)}s). Adjust the mix, then prepare its preview.${reason}`);
      } finally {
        input.dispose();
      }
    } catch (error) {
      if (!take.controller.signal.aborted) report(error);
    } finally {
      await cleanup(take);
    }
  }

  function cancel(text = "Narration discarded. Existing added audio is unchanged.") {
    releasePreview();
    const take = active;
    if (!take) return;
    take.controller.abort();
    active = null;
    if (take.phase === "recording") {
      void finish(take, false).catch(report);
    } else release(take);
    message(text);
    sync();
    showIdle();
  }

  async function start() {
    if (disabled || active) return;
    let take: Take | null = null;
    try {
      const { timeline, ranges, start, end, offset } = plan();
      const deviceId = device.value || picker?.deviceId();
      releasePreview();
      options.video.pause();
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.setAttribute("aria-label", "Muted video preview while recording narration");
      const target = new BufferTarget();
      take = {
        controller: new AbortController(), phase: "starting", stream: null, source: null,
        output: new Output({ format: new WavOutputFormat(), target }), target,
        video, timer: 0, animation: 0, stopMeter: null, offset,
      };
      active = take;
      preview.replaceChildren(video);
      sync();
      message("Allow microphone access to begin recording...");
      const signal = take.controller.signal;
      take.stream = await navigator.mediaDevices.getUserMedia({
        audio: { ...VOICE_AUDIO, deviceId: deviceConstraint(deviceId) },
      });
      signal.throwIfAborted();
      const track = take.stream.getAudioTracks()[0];
      if (!track) throw new Error("The selected microphone did not provide an audio track.");
      const session = take;
      let framesWritten = 0;
      take.source = new MediaStreamAudioTrackSource(track as MediaStreamAudioTrack, {
        codec: "pcm-f32",
        transform: {
          process: (sample) => {
            const position = sourceTimeToMixTime(video.currentTime, timeline);
            if (session.phase !== "recording" || position === null) return null;
            // Anchor packets to edited playback: pausing capture at a cut can drop a whole mic packet.
            const endFrame = Math.max(0, Math.round((position - offset) * sample.sampleRate));
            const startFrame = Math.max(0, endFrame - sample.numberOfFrames);
            const skip = Math.max(0, framesWritten - startFrame);
            const count = Math.min(sample.numberOfFrames, endFrame - startFrame);
            if (skip >= count) return null;
            const pieces: AudioSample[] = [];
            if (startFrame > framesWritten) {
              pieces.push(new AudioSample({
                data: new Float32Array((startFrame - framesWritten) * sample.numberOfChannels),
                format: "f32-planar", numberOfChannels: sample.numberOfChannels, sampleRate: sample.sampleRate,
                timestamp: framesWritten / sample.sampleRate,
              }));
            }
            const head = sample.numberOfFrames - count;
            const piece = sample.trim(head + skip, head + count);
            piece.setTimestamp(Math.max(startFrame, framesWritten) / sample.sampleRate);
            framesWritten = endFrame;
            pieces.push(piece);
            return pieces;
          },
        },
      }, { timestampBase: "zero" });
      const source = take.source;
      source.pause();
      source.errorPromise.catch((error: unknown) => {
        if (active !== session || signal.aborted) return;
        cancel("Narration could not be recorded. Existing added audio is unchanged.");
        report(error);
      });
      take.output.addAudioTrack(source);
      video.src = options.video.src;
      if (video.readyState < 1) await waitForMedia(video, "loadedmetadata", signal);
      signal.throwIfAborted();
      if (Math.abs(video.currentTime - start) > 0.001) {
        const seeked = waitForMedia(video, "seeked", signal);
        video.currentTime = start;
        await seeked;
      }
      video.playbackRate = timeline.speed;
      video.addEventListener("playing", () => { if (active === session) source.resume(); });
      video.addEventListener("waiting", () => source.pause());
      video.addEventListener("seeking", () => source.pause());
      video.addEventListener("seeked", () => { if (active === session && !video.paused && video.readyState >= 3) source.resume(); });
      video.addEventListener("error", () => {
        if (active !== session) return;
        cancel();
        report(new Error("Video playback failed during narration."));
      });
      const save = (reason = "") => {
        if (active === session) void finish(session, true, reason).catch(report);
      };
      video.addEventListener("ended", () => save());
      video.addEventListener("pause", () => { if (session.phase === "recording") save(); });
      track.addEventListener("ended", () => save(" The microphone disconnected."), { once: true });
      const advance = () => {
        if (session.phase !== "recording" || video.paused || video.seeking) return;
        if (video.currentTime >= end) save();
        else if (ranges && sourceTimeToMixTime(video.currentTime, timeline) === null) {
          const next = ranges.find((range) => range.start > video.currentTime);
          if (next) {
            source.pause();
            video.currentTime = next.start;
          }
        }
      };
      video.addEventListener("timeupdate", advance);
      await take.output.start();
      signal.throwIfAborted();
      take.phase = "recording";
      take.stopMeter = startLevelMeter(take.stream, level);
      const tick = () => {
        advance();
        const position = sourceTimeToMixTime(video.currentTime, timeline);
        if (position !== null) showProgress(position, offset, timeline.duration, true);
        if (active === session && session.phase === "recording") session.animation = requestAnimationFrame(tick);
      };
      take.animation = requestAnimationFrame(tick);
      await video.play();
      signal.throwIfAborted();
      if (active !== take || take.phase !== "recording") return;
      const showTime = () => {
        const position = sourceTimeToMixTime(video.currentTime, timeline) ?? offset;
        const remaining = formatDuration(Math.max(0, timeline.duration - position));
        message(`Recording narration ${formatDuration(Math.max(0, position - offset))}, ${remaining} left. Stop to keep, or discard this take.`);
      };
      showTime();
      take.timer = window.setInterval(showTime, 250);
      sync();
    } catch (error) {
      if (!take?.controller.signal.aborted) report(error);
      if (take) await cleanup(take);
    }
  }

  recordButton.addEventListener("click", () => { void start().catch(report); });
  stopButton.addEventListener("click", () => {
    if (active) void finish(active, true).catch(report);
  });
  discardButton.addEventListener("click", () => cancel());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && active?.phase === "recording") {
      void finish(active, true, " Recording stopped when the tab was hidden.").catch(report);
    }
  });
  window.addEventListener("pagehide", () => cancel());
  if (!supported) message("Microphone recording requires a supported browser and HTTPS or localhost.", true);
  sync(false);
  return {
    isBusy: () => !!active,
    cancel,
    reset() { cancel(); message(""); showIdle(); },
    /** Call when trims, speed or the video change, so the idle readout stays right. */
    refresh: showIdle,
    setDisabled(value: boolean) {
      disabled = value;
      if (value) cancel();
      sync();
    },
  };
}

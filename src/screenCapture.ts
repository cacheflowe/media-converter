// Screen capture: records a screen, window or tab (via getDisplayMedia) straight
// into a seekable MP4 with Mediabunny's MediaStream sources, then hands the
// result to the video workspace like a dropped file. Screenshots grab a single
// frame instead and land in the image workspace as a PNG. "Record Audio" captures
// only tab/system audio (and optionally the mic) to a WAV for the audio workspace.
//
// Mediabunny is used instead of MediaRecorder because MediaRecorder's WebM has
// no duration or seek index, which breaks scrubbing and trimming the preview.
// Frames are sampled at a fixed rate, so the file is constant-frame-rate even
// when the screen is static.

import {
  Output,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  WavOutputFormat,
  MediaStreamVideoTrackSource,
  MediaStreamAudioTrackSource,
  CanvasSource,
  getFirstEncodableVideoCodec,
  getFirstEncodableAudioCodec,
  QUALITY_LOW,
  QUALITY_MEDIUM,
  QUALITY_HIGH,
  QUALITY_VERY_HIGH,
} from "mediabunny";
import type { Quality } from "mediabunny";

const QUALITY_PRESETS: Record<string, Quality> = {
  low: QUALITY_LOW,
  medium: QUALITY_MEDIUM,
  high: QUALITY_HIGH,
  "very-high": QUALITY_VERY_HIGH,
};
import { formatBytes, formatDuration } from "./shared";
import { createDevicePicker, deviceConstraint, startLevelMeter } from "./capturePreview";
import { createWebcamCompositor, drawWebcamPip, WEBCAM_SIZES } from "./webcamCompositor";
import type { WebcamCorner } from "./webcamCompositor";

/**
 * Swaps the tab's favicon for a pulsing red "recording" dot while active, and
 * prefixes the title with the elapsed time. Browsers don't animate SVG/GIF
 * favicons consistently, so frames are drawn to a canvas and swapped in.
 * Background tabs throttle timers to ~1/s, which just slows the pulse.
 */
function createRecordingIndicator() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  let link: HTMLLinkElement | null = null;
  let previousIcons: HTMLLinkElement[] = [];
  let originalTitle = "";
  let timer = 0;

  function drawFrame(t: number) {
    const c = size / 2;
    const phase = (t % 1200) / 1200; // one pulse every 1.2s
    ctx.clearRect(0, 0, size, size);
    // Expanding, fading ring
    ctx.beginPath();
    ctx.arc(c, c, 20 + phase * 9, 0, Math.PI * 2);
    ctx.lineWidth = 7;
    ctx.strokeStyle = `rgba(229, 72, 77, ${0.9 * (1 - phase)})`;
    ctx.stroke();
    // Solid dot that breathes slightly
    ctx.beginPath();
    ctx.arc(c, c, 18 + Math.sin(phase * Math.PI * 2) * 4, 0, Math.PI * 2);
    ctx.fillStyle = "#e5484d";
    ctx.fill();
    link!.href = canvas.toDataURL("image/png");
  }

  return {
    start(startedAt: number) {
      if (link) return;
      // Detach existing icons so ours wins, and restore them afterwards
      previousIcons = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')];
      previousIcons.forEach((el) => el.remove());
      link = document.createElement("link");
      link.rel = "icon";
      link.type = "image/png";
      document.head.append(link);
      originalTitle = document.title;
      const tick = () => {
        const now = performance.now();
        drawFrame(now);
        const elapsed = formatDuration((now - startedAt) / 1000).replace(/\.\d+$/, "");
        document.title = `● ${elapsed} · ${originalTitle}`;
      };
      tick();
      timer = window.setInterval(tick, 100);
    },
    stop() {
      if (!link) return;
      clearInterval(timer);
      link.remove();
      link = null;
      document.head.append(...previousIcons);
      previousIcons = [];
      document.title = originalTitle;
    },
  };
}

type ScreenCaptureOptions = {
  root: Document | ShadowRoot;
  /** Called with the finished recording (video) or screenshot (PNG). */
  onCaptured: (file: File) => void | Promise<void>;
};

/** Grabs the current frame of a live video track as a canvas. */
async function grabFrame(track: MediaStreamTrack): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  // ImageCapture reads straight from the track, so it works even if this tab is
  // in the background (Chrome stops painting hidden <video> elements)
  const ImageCaptureCtor = (window as any).ImageCapture;
  if (ImageCaptureCtor) {
    try {
      const bitmap: ImageBitmap = await new ImageCaptureCtor(track).grabFrame();
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return canvas;
    } catch {
      // fall back to a <video> element below
    }
  }
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  await video.play();
  if ("requestVideoFrameCallback" in video) {
    await new Promise((resolve) => (video as any).requestVideoFrameCallback(resolve));
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0);
  video.pause();
  video.srcObject = null;
  return canvas;
}

/**
 * Chrome applies echo cancellation, noise suppression and auto gain to shared
 * audio by default, which makes music and system sounds sound muffled/"tunnel-y".
 * Turn it all off to capture the audio as the app outputs it.
 */
const RAW_AUDIO: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

/**
 * The mic gets the opposite treatment: explicitly request every voice-cleanup
 * feature (browsers default to these, but being explicit guards against a
 * remembered/disabled state). `voiceIsolation` is a newer, Chrome-only
 * constraint that's ignored where unsupported.
 */
const VOICE_AUDIO = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  voiceIsolation: true,
} as MediaTrackConstraints;

/**
 * Live mock of a webcam recording's layout: a stand-in screen (or the last
 * screen frame seen, from a screenshot or recording) with the webcam drawn on
 * it exactly as the recording will draw it. The browser only reveals which
 * screen gets shared once recording starts, hence the stand-in.
 */
function createLayoutPreview(
  canvas: HTMLCanvasElement,
  cam: HTMLVideoElement,
  getLayout: () => { corner: WebcamCorner; size: number },
) {
  const ctx = canvas.getContext("2d")!;
  let screen: HTMLCanvasElement | null = null;
  let raf = 0;

  function drawPlaceholder() {
    const { width: w, height: h } = canvas;
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#3a3f4b");
    bg.addColorStop(1, "#23262d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // A suggestion of a window, so the PiP's size reads against something
    const pad = w * 0.06;
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.beginPath();
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, w * 0.012);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.fillRect(pad, pad, w - pad * 2, h * 0.07);
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.font = `${Math.round(h * 0.06)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Your screen", w / 2, h / 2);
  }

  function draw() {
    if (screen) ctx.drawImage(screen, 0, 0, canvas.width, canvas.height);
    else drawPlaceholder();
    if (cam.readyState >= 2) {
      const { corner, size } = getLayout();
      drawWebcamPip(ctx, cam, cam.videoWidth, cam.videoHeight, corner, size);
    }
  }

  const tick = () => {
    draw();
    raf = requestAnimationFrame(tick);
  };

  return {
    setRunning(on: boolean) {
      cancelAnimationFrame(raf);
      raf = on ? requestAnimationFrame(tick) : 0;
    },
    /** Use a real screen frame as the preview's background (scaled down, aspect kept). */
    setScreen(frame: HTMLCanvasElement) {
      if (!frame.width || !frame.height) return;
      const w = 640;
      const h = Math.max(2, Math.round((w * frame.height) / frame.width));
      const copy = document.createElement("canvas");
      copy.width = w;
      copy.height = h;
      copy.getContext("2d")!.drawImage(frame, 0, 0, w, h);
      screen = copy;
      canvas.width = w;
      canvas.height = h;
      draw();
    },
  };
}

/**
 * A small live copy of the frames being recorded (webcam recordings only, as
 * those are drawn to a canvas we can copy from). Throttled so it can't compete
 * with the encoder, and driven by requestAnimationFrame, which stops entirely
 * while this tab is in the background, so it's free while you're looking at the
 * screen being recorded.
 */
function createLivePreview(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const INTERVAL_MS = 100; // ~10 fps
  let raf = 0;
  let last = 0;

  return {
    start(source: HTMLCanvasElement) {
      canvas.width = 640;
      canvas.height = Math.max(2, Math.round((640 * source.height) / source.width));
      canvas.style.display = "";
      const tick = (now: number) => {
        if (now - last >= INTERVAL_MS) {
          last = now;
          ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      canvas.style.display = "none";
    },
  };
}

const timestamp = () => new Date().toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createScreenCapture({ root, onCaptured }: ScreenCaptureOptions) {
  const get = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  const bar = get<HTMLElement>("screen-capture-bar");
  const startBtn = get<HTMLButtonElement>("capture-start");
  const audioBtn = get<HTMLButtonElement>("capture-audio");
  const stopBtn = get<HTMLButtonElement>("capture-stop");
  const systemAudio = get<HTMLInputElement>("capture-system-audio");
  const mic = get<HTMLInputElement>("capture-mic");
  const cam = get<HTMLInputElement>("capture-cam");
  const camCorner = get<HTMLSelectElement>("capture-cam-corner");
  const camSize = get<HTMLSelectElement>("capture-cam-size");
  const fpsSelect = get<HTMLSelectElement>("capture-fps");
  const qualitySelect = get<HTMLSelectElement>("capture-quality");
  const options = get<HTMLElement>("capture-options");
  const status = get<HTMLElement>("capture-status");
  const shotWrap = get<HTMLElement>("capture-shot");
  const shotBtn = get<HTMLButtonElement>("capture-screenshot");
  const shotDelay = get<HTMLSelectElement>("capture-shot-delay");
  const devices = get<HTMLElement>("capture-options").querySelector(".capture-devices") as HTMLElement;

  if (!navigator.mediaDevices?.getDisplayMedia) {
    // e.g. mobile browsers
    bar.style.display = "none";
    return;
  }

  let session: {
    output: Output;
    target: BufferTarget;
    streams: MediaStream[];
    audioContext: AudioContext | null;
    startedAt: number;
    timer: number;
    ext: string;
    mime: string;
    prefix: string;
    compositor?: ReturnType<typeof createWebcamCompositor>;
  } | null = null;
  let stopping = false;
  let lastUrl: string | null = null;
  const indicator = createRecordingIndicator();

  const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

  const livePreview = createLivePreview(get<HTMLCanvasElement>("capture-live-preview"));

  // Device pickers: choose the mic / webcam and preview them before recording
  const camPreview = get<HTMLVideoElement>("capture-cam-preview");
  const layoutPreview = createLayoutPreview(get<HTMLCanvasElement>("capture-layout-preview"), camPreview, () => ({
    corner: camCorner.value as WebcamCorner,
    size: WEBCAM_SIZES[camSize.value] ?? WEBCAM_SIZES.medium,
  }));
  const micLevel = get<HTMLElement>("capture-mic-level");
  let stopMeter: (() => void) | null = null;
  const micPicker = createDevicePicker({
    kind: "audioinput",
    checkbox: mic,
    select: get<HTMLSelectElement>("capture-mic-device"),
    wrap: get<HTMLElement>("capture-mic-row"),
    constraints: (deviceId) => ({ audio: { ...VOICE_AUDIO, deviceId } }),
    onStream: (stream) => {
      stopMeter?.();
      stopMeter = stream ? startLevelMeter(stream, micLevel) : null;
    },
    onError: (message) => (status.textContent = message),
    storageKey: "media-converter.mic-device",
  });
  const camPicker = createDevicePicker({
    kind: "videoinput",
    checkbox: cam,
    select: get<HTMLSelectElement>("capture-cam-device"),
    wrap: get<HTMLElement>("capture-cam-row"),
    constraints: (deviceId) => ({ video: { deviceId, width: { ideal: 640 }, height: { ideal: 360 } }, audio: false }),
    onStream: (stream) => {
      camPreview.srcObject = stream;
      if (stream) void camPreview.play().catch(() => {});
      layoutPreview.setRunning(!!stream);
    },
    onError: (message) => (status.textContent = message),
    storageKey: "media-converter.cam-device",
  });
  const updateDevicesRow = () => (devices.style.display = mic.checked || cam.checked ? "" : "none");
  mic.addEventListener("change", updateDevicesRow);
  cam.addEventListener("change", updateDevicesRow);
  updateDevicesRow();

  /** The preview streams are released while recording, since cameras often can't be opened twice. */
  const releasePreviews = () => {
    micPicker.release();
    camPicker.release();
  };
  const resumePreviews = () => {
    micPicker.resume();
    camPicker.resume();
  };

  function setRecordingUI(recording: boolean) {
    startBtn.style.display = recording ? "none" : "";
    audioBtn.style.display = recording ? "none" : "";
    options.style.display = recording ? "none" : "";
    stopBtn.style.display = recording ? "" : "none";
    shotWrap.style.display = recording ? "none" : "";
    bar.classList.toggle("is-recording", recording);
    if (!recording) resumePreviews();
  }

  /** Shows a status message with a download link for the captured file. */
  function offerDownload(file: File, message: string) {
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = lastUrl;
    link.download = file.name;
    link.textContent = file.type.startsWith("image/") ? "Download screenshot" : "Download recording";
    status.replaceChildren(message, link);
  }

  async function screenshot() {
    if (session) return;
    const delay = parseInt(shotDelay.value) || 0;
    let stream: MediaStream | null = null;
    shotBtn.disabled = startBtn.disabled = audioBtn.disabled = true;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0];
      for (let s = delay; s > 0; s--) {
        status.textContent = `📸 Capturing in ${s}…`;
        await wait(1000);
      }
      // Let the browser's share picker finish fading out of the first frames
      if (!delay) await wait(300);
      const canvas = await grabFrame(track);
      layoutPreview.setScreen(canvas);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Could not encode the screenshot.");
      const file = new File([blob], `screenshot_${timestamp()}.png`, { type: "image/png" });
      offerDownload(file, `Screenshot ${canvas.width}×${canvas.height} (${formatBytes(file.size)}) — loaded below for editing. `);
      console.log(`Screenshot captured: ${file.name}, ${canvas.width}x${canvas.height}, ${formatBytes(file.size)}.`);
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
      await onCaptured(file);
    } catch (err: any) {
      if (err?.name === "NotAllowedError") {
        status.textContent = "Screenshot was cancelled.";
      } else {
        console.error("Screenshot failed:", err);
        status.textContent = `Screenshot failed: ${err?.message || err}`;
      }
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      shotBtn.disabled = startBtn.disabled = audioBtn.disabled = false;
    }
  }

  /** One audio track from the shared tab/system audio and/or the microphone (mixed if both). */
  function combineAudio(tracks: MediaStreamTrack[]) {
    if (tracks.length <= 1) return { track: tracks[0] ?? null, audioContext: null };
    const audioContext = new AudioContext();
    const dest = audioContext.createMediaStreamDestination();
    for (const t of tracks) audioContext.createMediaStreamSource(new MediaStream([t])).connect(dest);
    return { track: dest.stream.getAudioTracks()[0], audioContext };
  }

  async function start() {
    if (session) return;
    const fps = parseInt(fpsSelect.value) || 30;
    const streams: MediaStream[] = [];
    releasePreviews();
    try {
      // Ask for the webcam first so a denied/missing camera fails before the screen picker
      let webcamTrack: MediaStreamTrack | null = null;
      if (cam.checked) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: deviceConstraint(camPicker.deviceId()),
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: fps },
            },
            audio: false,
          });
          streams.push(camStream);
          webcamTrack = camStream.getVideoTracks()[0];
        } catch (err: any) {
          throw new Error(`Webcam unavailable: ${err?.message || err}`);
        }
      }
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: fps } },
        audio: systemAudio.checked && RAW_AUDIO,
      });
      streams.push(display);
      if (mic.checked) {
        try {
          streams.push(await navigator.mediaDevices.getUserMedia({ audio: { ...VOICE_AUDIO, deviceId: deviceConstraint(micPicker.deviceId()) } }));
        } catch (err) {
          console.warn("Microphone unavailable; recording without it:", err);
        }
      }

      const videoTrack = display.getVideoTracks()[0];
      // Remember a frame of this screen for the webcam layout preview (after the
      // share picker has faded out of it)
      setTimeout(() => {
        if (videoTrack.readyState === "live") void grabFrame(videoTrack).then(layoutPreview.setScreen, () => {});
      }, 1000);
      const { width = 1920, height = 1080 } = videoTrack.getSettings();
      const w = even(width);
      const h = even(height);

      // Prefer MP4/H.264 (plays everywhere); fall back to WebM
      const videoCodec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1", "vp8"], { width: w, height: h });
      if (!videoCodec) throw new Error("This browser can't encode video at this size.");
      const isMp4 = videoCodec === "avc" || videoCodec === "av1";
      const format = isMp4 ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat();
      const target = new BufferTarget();
      const output = new Output({ format, target });

      // A quality preset (scaled by resolution) or a fixed Mbps target
      const bitrate = QUALITY_PRESETS[qualitySelect.value] ?? (parseFloat(qualitySelect.value) || 5) * 1_000_000;
      const errorSources: Promise<void>[] = [];
      let compositor: ReturnType<typeof createWebcamCompositor> | undefined;
      if (webcamTrack) {
        // Composite the screen and webcam onto a canvas and encode that instead
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const canvasSource = new CanvasSource(canvas, { codec: videoCodec, bitrate, contentHint: "detail" });
        output.addVideoTrack(canvasSource, { frameRate: fps });
        compositor = createWebcamCompositor({
          canvas,
          source: canvasSource,
          screenTrack: videoTrack,
          webcamTrack,
          fps,
          corner: camCorner.value as WebcamCorner,
          size: WEBCAM_SIZES[camSize.value] ?? WEBCAM_SIZES.medium,
          onError: (err) => {
            console.error("Screen capture error:", err);
            status.textContent = `Recording error: ${(err as any)?.message || err}`;
            void stop();
          },
        });
      } else {
        const videoSource = new MediaStreamVideoTrackSource(
          videoTrack as MediaStreamVideoTrack,
          {
            codec: videoCodec,
            bitrate,
            // Favor sharp text/UI over smooth motion
            contentHint: "detail",
            // Keep the first frame's size if a captured window is resized, and
            // force even dimensions (odd sizes trip up encoders)
            sizeChangeBehavior: "contain",
            ...(w !== width || h !== height ? { transform: { width: w, height: h, fit: "contain" as const } } : {}),
          },
          { frameRate: fps },
        );
        output.addVideoTrack(videoSource, { frameRate: fps });
        errorSources.push(videoSource.errorPromise);
      }

      const audioTracks = streams.flatMap((s) => s.getAudioTracks());
      const { track: audioTrack, audioContext } = combineAudio(audioTracks);
      if (audioTrack) {
        const audioCodec = await getFirstEncodableAudioCodec(isMp4 ? ["aac", "opus"] : ["opus"]);
        if (audioCodec) {
          const audioSource = new MediaStreamAudioTrackSource(audioTrack as MediaStreamAudioTrack, {
            codec: audioCodec,
            bitrate: 160_000,
          });
          output.addAudioTrack(audioSource);
          errorSources.push(audioSource.errorPromise);
        }
      }

      // Surface encoder/capture errors mid-recording and save what we have
      Promise.race(errorSources).catch((err) => {
        console.error("Screen capture error:", err);
        status.textContent = `Recording error: ${err?.message || err}`;
        void stop();
      });

      await output.start();
      const startedAt = performance.now();
      session = {
        output,
        target,
        streams,
        audioContext,
        startedAt,
        ext: isMp4 ? "mp4" : "webm",
        mime: isMp4 ? "video/mp4" : "video/webm",
        prefix: "screen-capture",
        compositor,
        timer: window.setInterval(() => {
          status.textContent = `● Recording ${formatDuration((performance.now() - startedAt) / 1000).replace(/\.\d+$/, "")}`;
        }, 250),
      };
      compositor?.start();
      // Live copy of the recording, unless a browser tab is being shared: that may
      // be this tab, and the preview would then appear inside its own recording
      if (compositor && videoTrack.getSettings().displaySurface !== "browser") livePreview.start(compositor.canvas);
      status.textContent = "● Recording 0:00";
      setRecordingUI(true);
      indicator.start(startedAt);
      console.log(
        `Screen capture started: ${w}x${h} @ ${fps} fps, ${videoCodec} (${qualitySelect.selectedOptions[0]?.text})${webcamTrack ? " + webcam" : ""}${audioTrack ? ` + ${audioTracks.length > 1 ? "mixed " : ""}audio` : ", no audio"}.`,
      );

      // The browser's own "Stop sharing" button ends the video track
      videoTrack.addEventListener("ended", () => void stop());
    } catch (err: any) {
      streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      livePreview.stop();
      resumePreviews();
      if (err?.name === "NotAllowedError") {
        status.textContent = "Screen capture was cancelled.";
      } else {
        console.error("Screen capture failed:", err);
        status.textContent = `Screen capture failed: ${err?.message || err}`;
      }
    }
  }

  /**
   * Records tab/system audio (plus the mic, if checked) to a WAV and loads it in
   * the audio workspace. getDisplayMedia always needs a video track, so the
   * share is requested as usual and the video is simply never encoded.
   */
  async function startAudio() {
    if (session) return;
    const streams: MediaStream[] = [];
    releasePreviews();
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: RAW_AUDIO });
      streams.push(display);
      if (!display.getAudioTracks().length && !mic.checked) {
        throw new Error('No audio was shared. In the picker, choose a tab or entire screen and enable "Share audio".');
      }
      if (mic.checked) {
        try {
          streams.push(await navigator.mediaDevices.getUserMedia({ audio: { ...VOICE_AUDIO, deviceId: deviceConstraint(micPicker.deviceId()) } }));
        } catch (err) {
          console.warn("Microphone unavailable; recording without it:", err);
        }
      }

      const audioTracks = streams.flatMap((s) => s.getAudioTracks());
      const { track: audioTrack, audioContext } = combineAudio(audioTracks);
      if (!audioTrack) throw new Error("No audio source is available.");

      // Lossless WAV is best for editing; fall back to a compressed codec
      const audioCodec = await getFirstEncodableAudioCodec(["pcm-s16", "opus", "aac"]);
      if (!audioCodec) throw new Error("This browser can't encode audio.");
      const isWav = audioCodec === "pcm-s16";
      const isOpus = audioCodec === "opus";
      const format = isWav ? new WavOutputFormat() : isOpus ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: "in-memory" });
      const target = new BufferTarget();
      const output = new Output({ format, target });
      const audioSource = new MediaStreamAudioTrackSource(audioTrack as MediaStreamAudioTrack, {
        codec: audioCodec,
        bitrate: 192_000,
      });
      output.addAudioTrack(audioSource);
      audioSource.errorPromise.catch((err) => {
        console.error("Audio capture error:", err);
        status.textContent = `Recording error: ${err?.message || err}`;
        void stop();
      });

      await output.start();
      const startedAt = performance.now();
      session = {
        output,
        target,
        streams,
        audioContext,
        startedAt,
        ext: format.fileExtension.replace(/^\./, ""),
        mime: isWav ? "audio/wav" : isOpus ? "audio/webm" : "audio/mp4",
        prefix: "audio-capture",
        timer: window.setInterval(() => {
          status.textContent = `● Recording audio ${formatDuration((performance.now() - startedAt) / 1000).replace(/\.\d+$/, "")}`;
        }, 250),
      };
      status.textContent = "● Recording audio 0:00";
      setRecordingUI(true);
      indicator.start(startedAt);
      console.log(`Audio capture started: ${audioCodec}${audioTracks.length > 1 ? ", mixed sources" : ""}.`);

      // The browser's own "Stop sharing" button ends the shared tracks
      display.getTracks().forEach((t) => t.addEventListener("ended", () => void stop()));
    } catch (err: any) {
      streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      resumePreviews();
      if (err?.name === "NotAllowedError") {
        status.textContent = "Audio capture was cancelled.";
      } else {
        console.error("Audio capture failed:", err);
        status.textContent = `Audio capture failed: ${err?.message || err}`;
      }
    }
  }

  async function stop() {
    if (!session || stopping) return;
    stopping = true;
    const s = session;
    clearInterval(s.timer);
    indicator.stop();
    livePreview.stop();
    status.textContent = "Finishing recording…";
    try {
      await s.compositor?.stop();
      await s.output.finalize();
    } finally {
      s.streams.forEach((st) => st.getTracks().forEach((t) => t.stop()));
      void s.audioContext?.close();
      session = null;
      stopping = false;
      setRecordingUI(false);
    }

    const buffer = s.target.buffer;
    if (!buffer) {
      status.textContent = "Recording was empty.";
      return;
    }
    const file = new File([buffer], `${s.prefix}_${timestamp()}.${s.ext}`, { type: s.mime });
    // Offer the raw recording directly; it's also loaded below for editing
    offerDownload(file, `Recorded ${formatBytes(file.size)} — loaded below for editing. `);
    console.log(`Screen capture finished: ${file.name}, ${formatBytes(file.size)}.`);
    await onCaptured(file);
  }

  startBtn.addEventListener("click", () => void start());
  cam.addEventListener("change", () => {
    camCorner.disabled = camSize.disabled = !cam.checked;
  });
  audioBtn.addEventListener("click", () => void startAudio());
  stopBtn.addEventListener("click", () => void stop());
  shotBtn.addEventListener("click", () => void screenshot());
}

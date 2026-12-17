// Camera recording: record yourself with a webcam or phone camera (no screen),
// optionally cropped to portrait (9:16) or square, then hand the result to the
// video workspace like a dropped file. Separate from screen capture because
// phones can't share their screen, so that card is hidden there, and this one
// is the way to record on a phone.
//
// One camera + mic stream feeds both the preview and the recording: phones
// often can't open a camera twice, and reusing it means recording starts
// instantly. The preview shows the framing with CSS (object-fit: cover in a box
// of the chosen aspect ratio, which is exactly a centered crop), and the
// recording applies the same crop with Mediabunny's transform, so there's no
// per-frame canvas work where the browser can read camera frames directly
// (MediaStreamTrackProcessor, e.g. Chrome). Elsewhere (Safari, iOS, Firefox)
// frames are copied from the preview <video> onto a canvas instead: Mediabunny's
// own fallback for Safari posts the track to a worker without transferring it,
// which fails there with "The object cannot be cloned". Dual-camera layouts
// always composite the two previews onto a canvas.

import { logger } from "./logger";
import {
  Output,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  MediaStreamVideoTrackSource,
  MediaStreamAudioTrackSource,
  CanvasSource,
  getFirstEncodableVideoCodec,
  getFirstEncodableAudioCodec,
  QUALITY_HIGH,
} from "mediabunny";
import { closeAudioSource, deviceConstraint, startLevelMeter, VOICE_AUDIO } from "./capturePreview";
import { createRecordingIndicator } from "./screenCapture";
import { formatBytes, formatDuration } from "./shared";

export type Framing = "original" | "portrait" | "square";
type CameraLayout = "single" | "pip" | "split";

/** Width / height of each cropped framing. */
const FRAMING_ASPECT: Record<Exclude<Framing, "original">, number> = { portrait: 9 / 16, square: 1 };

const FPS = 30;
const CAMERA_KEY = "media-converter.camera-only-device";
const MIC_KEY = "media-converter.mic-device"; // shared with the screen recorder's mic picker
const FRAMING_KEY = "media-converter.camera-framing";

const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

/**
 * The centered crop of a width × height frame for a framing, in whole, even
 * pixels; null to keep the frame as it is. A frame that's already narrower
 * than the target (a portrait phone camera, for portrait) is cropped
 * top/bottom instead.
 */
export function cropFor(width: number, height: number, framing: Framing) {
  if (framing === "original" || !width || !height) return null;
  const aspect = FRAMING_ASPECT[framing];
  // Crop only the side that's too long; the other keeps its full size
  const tooWide = width / height > aspect;
  const h = even(tooWide ? height : Math.min(height, width / aspect));
  const w = even(tooWide ? Math.min(width, height * aspect) : width);
  if (w >= width - 1 && h >= height - 1) return null; // already this shape
  return { left: Math.floor((width - w) / 2), top: Math.floor((height - h) / 2), width: w, height: h };
}

/**
 * Copies the playing preview video onto `canvas` at a fixed frame rate,
 * cropped to the framing, and adds each frame to the encoder. If the frame
 * changes shape (a phone turned mid-recording), it's fitted inside the canvas.
 */
function createFramePump(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  source: CanvasSource,
  framing: Framing,
  onError: (err: unknown) => void,
  secondary?: { video: HTMLVideoElement; layout: Exclude<CameraLayout, "single"> },
) {
  const ctx = canvas.getContext("2d")!;
  let startedAt = 0;
  let frameIndex = 0;
  let timer = 0;
  let pending: Promise<void> | null = null;

  function draw() {
    if (secondary) {
      if (video.readyState < 2 || secondary.video.readyState < 2
        || !video.videoWidth || !secondary.video.videoWidth) return false;
      const { width, height } = canvas;
      const cover = (input: HTMLVideoElement, x: number, y: number, w: number, h: number) => {
        const sw = input.videoWidth;
        const sh = input.videoHeight;
        const scale = Math.max(w / sw, h / sh);
        const cropWidth = w / scale;
        const cropHeight = h / scale;
        ctx.drawImage(input, (sw - cropWidth) / 2, (sh - cropHeight) / 2,
          cropWidth, cropHeight, x, y, w, h);
      };
      if (secondary.layout === "split") {
        cover(video, 0, 0, width / 2, height);
        cover(secondary.video, width / 2, 0, width / 2, height);
      } else {
        cover(video, 0, 0, width, height);
        const x = width * 0.67;
        const y = height * 0.67;
        const w = width * 0.30;
        const h = height * 0.30;
        ctx.fillStyle = "white";
        const border = Math.max(2, width * 0.003);
        ctx.fillRect(x, y, w, h);
        cover(secondary.video, x + border, y + border, w - border * 2, h - border * 2);
      }
      return true;
    }
    const sw = video.videoWidth;
    const sh = video.videoHeight;
    if (!sw || !sh || video.readyState < 2) return false;
    const c = cropFor(sw, sh, framing) ?? { left: 0, top: 0, width: sw, height: sh };
    const { width: cw, height: ch } = canvas;
    const scale = Math.min(cw / c.width, ch / c.height);
    const dw = c.width * scale;
    const dh = c.height * scale;
    if (dw < cw - 1 || dh < ch - 1) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.drawImage(video, c.left, c.top, c.width, c.height, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    return true;
  }

  function tick() {
    if (pending) return; // encoder backpressure: skip rather than queue up
    const due = Math.floor(((performance.now() - startedAt) / 1000) * FPS);
    if (frameIndex > due) return;
    if (due - frameIndex > 1) frameIndex = due; // fell behind; don't burst-encode
    if (!draw()) return;
    pending = source
      .add(frameIndex / FPS, 1 / FPS)
      .catch(onError)
      .finally(() => {
        pending = null;
      });
    frameIndex++;
  }

  return {
    start() {
      startedAt = performance.now();
      timer = window.setInterval(tick, Math.floor(500 / FPS));
    },
    /** Stops sampling and waits for the last frame to reach the encoder. */
    async stop() {
      clearInterval(timer);
      await pending;
    },
  };
}

const read = (key: string) => {
  try {
    return localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable; the choice just isn't remembered
  }
};
const timestamp = () => new Date().toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");

type CameraCaptureOptions = {
  root: Document | ShadowRoot;
  /** Called with the finished recording. */
  onCaptured: (file: File) => void | Promise<void>;
};

export function createCameraCapture({ root, onCaptured }: CameraCaptureOptions) {
  const get = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id);
    if (!el) throw new Error(`DOM element not found: #${id}`);
    return el as T;
  };
  const bar = get<HTMLElement>("camera-capture-bar");
  const openBtn = get<HTMLButtonElement>("camera-open");
  const panel = get<HTMLElement>("camera-panel");
  const stage = get<HTMLElement>("camera-stage");
  let preview = get<HTMLVideoElement>("camera-preview");
  const secondPreview = get<HTMLVideoElement>("camera-secondary-preview");
  const recBadge = get<HTMLElement>("camera-rec-badge");
  const options = get<HTMLElement>("camera-options");
  const camSelect = get<HTMLSelectElement>("camera-device");
  const secondSelect = get<HTMLSelectElement>("camera-secondary-device");
  const secondRow = get<HTMLElement>("camera-secondary-row");
  const layoutSelect = get<HTMLSelectElement>("camera-layout");
  const framingSelect = get<HTMLSelectElement>("camera-framing");
  const mic = get<HTMLInputElement>("camera-mic");
  const micRow = get<HTMLElement>("camera-mic-row");
  const micSelect = get<HTMLSelectElement>("camera-mic-device");
  const micLevel = get<HTMLElement>("camera-mic-level");
  const startBtn = get<HTMLButtonElement>("camera-start");
  const stopBtn = get<HTMLButtonElement>("camera-stop");
  const closeBtn = get<HTMLButtonElement>("camera-close");
  const status = get<HTMLElement>("camera-status");

  if (!navigator.mediaDevices?.getUserMedia) {
    bar.style.display = "none";
    return { close: () => {} };
  }

  const savedFraming = read(FRAMING_KEY);
  if (savedFraming && [...framingSelect.options].some((o) => o.value === savedFraming)) framingSelect.value = savedFraming;

  let stream: MediaStream | null = null;
  let secondStream: MediaStream | null = null;
  let stopMeter: (() => void) | null = null;
  // Bumped on every open/close, so a slow getUserMedia from an earlier request is dropped
  let seq = 0;
  let session: {
    output: Output;
    target: BufferTarget;
    ext: string;
    mime: string;
    timer: number;
    pump?: ReturnType<typeof createFramePump>;
    audioSource?: MediaStreamAudioTrackSource;
  } | null = null;
  let stopping = false;
  let lastUrl: string | null = null;
  const indicator = createRecordingIndicator();

  const framing = () => framingSelect.value as Framing;

  /** Sizes the preview box to the framing's shape (or the camera's own). */
  function updateStage() {
    const { videoWidth: w, videoHeight: h } = preview;
    const f = framing();
    const aspect = f === "original" ? (w && h ? w / h : 16 / 9) : FRAMING_ASPECT[f];
    stage.style.setProperty("--camera-aspect", String(aspect));
  }

  async function populate(kind: "videoinput" | "audioinput", select: HTMLSelectElement, activeId: string | undefined) {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === kind && d.deviceId !== "communications",
    );
    select.replaceChildren(
      ...devices.map((d, i) => {
        const option = document.createElement("option");
        option.value = d.deviceId;
        option.textContent = d.label || `${kind === "audioinput" ? "Microphone" : "Camera"} ${i + 1}`;
        return option;
      }),
    );
    if (activeId && devices.some((d) => d.deviceId === activeId)) select.value = activeId;
  }

  function release() {
    seq++;
    stopMeter?.();
    stopMeter = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    secondStream?.getTracks().forEach((t) => t.stop());
    secondStream = null;
    preview.srcObject = null;
    secondPreview.srcObject = null;
  }

  /** Opens (or re-opens, after a device change) the camera and mic. */
  async function open(fallbackMessage = "") {
    release();
    const mine = seq;
    status.textContent = "Opening camera…";
    startBtn.disabled = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: deviceConstraint(camSelect.value || read(CAMERA_KEY)),
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: FPS },
        },
        audio: mic.checked ? { ...VOICE_AUDIO, deviceId: deviceConstraint(micSelect.value || read(MIC_KEY)) } : false,
      });
      if (mine !== seq) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      const videoTrack = s.getVideoTracks()[0];
      const audioTrack = s.getAudioTracks()[0];
      // Device names are only visible once permission is granted, so fill the lists now
      await populate("videoinput", camSelect, videoTrack?.getSettings().deviceId);
      if (audioTrack) await populate("audioinput", micSelect, audioTrack.getSettings().deviceId);
      if (mine !== seq) return;
      // Mirror the preview for a front / desktop camera, like a selfie view (the recording isn't mirrored)
      stage.classList.toggle("is-mirrored", videoTrack?.getSettings().facingMode !== "environment");
      // A fresh <video> for each camera: reusing one across a switch can keep
      // the old camera's size (iOS), drawing the new image inside a black border
      const fresh = preview.cloneNode(false) as HTMLVideoElement;
      fresh.muted = true;
      fresh.playsInline = true;
      fresh.addEventListener("resize", updateStage);
      fresh.addEventListener("loadedmetadata", updateStage);
      preview.replaceWith(fresh);
      preview = fresh;
      preview.srcObject = s;
      await preview.play();
      if (mine !== seq) return;
      const layout = layoutSelect.value as CameraLayout;
      secondRow.hidden = layout === "single";
      secondPreview.hidden = layout === "single";
      stage.dataset.layout = layout;
      if (layout !== "single") {
        const currentId = videoTrack?.getSettings().deviceId;
        const devices = (await navigator.mediaDevices.enumerateDevices())
          .filter(device => device.kind === "videoinput" && device.deviceId && device.deviceId !== currentId);
        if (mine !== seq) return;
        if (!currentId || !devices.length) throw new Error("A second distinct camera is unavailable.");
        const previous = secondSelect.value;
        secondSelect.replaceChildren(...devices.map((device, index) => {
          const option = document.createElement("option");
          option.value = device.deviceId;
          option.textContent = device.label || `Camera ${index + 2}`;
          return option;
        }));
        if (devices.some(device => device.deviceId === previous)) secondSelect.value = previous;
        const extra = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: secondSelect.value }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: FPS } },
          audio: false,
        });
        if (mine !== seq) { extra.getTracks().forEach(track => track.stop()); return; }
        secondStream = extra;
        const secondTrack = extra.getVideoTracks()[0];
        if (!secondTrack || secondTrack.getSettings().deviceId === currentId) {
          throw new Error("The browser did not open a distinct second camera.");
        }
        secondPreview.srcObject = extra;
        await secondPreview.play();
        if (mine !== seq) return;
        await new Promise<void>((resolve, reject) => {
          const start = performance.now();
          const check = () => {
            if (mine !== seq) { resolve(); return; }
            if (videoTrack.readyState !== "live" || secondTrack.readyState !== "live") {
              reject(new Error("This device cannot keep both cameras active."));
            } else if (!videoTrack.muted && !secondTrack.muted && preview.readyState >= 2 && secondPreview.readyState >= 2
              && preview.videoWidth && secondPreview.videoWidth) resolve();
            else if (performance.now() - start > 5000) reject(new Error("Both cameras could not stay active."));
            else window.setTimeout(check, 100);
          };
          check();
        });
        if (mine !== seq) return;
        stage.classList.remove("is-mirrored");
        const cameraLost = () => {
          if (mine !== seq) return;
          status.textContent = "A camera stopped. Dual-camera recording ended.";
          if (session) void stop("A camera stopped. Recording ended early.");
          else {
            layoutSelect.value = "single";
            void open("A camera stopped; switched back to one camera.");
          }
        };
        videoTrack.addEventListener("ended", cameraLost, { once: true });
        secondTrack.addEventListener("ended", cameraLost, { once: true });
        videoTrack.addEventListener("mute", cameraLost, { once: true });
        secondTrack.addEventListener("mute", cameraLost, { once: true });
      }
      if (mine !== seq) return;
      stopMeter = audioTrack ? startLevelMeter(new MediaStream([audioTrack]), micLevel) : null;
      panel.style.display = "";
      openBtn.style.display = "none";
      micRow.style.display = audioTrack ? "" : "none";
      startBtn.disabled = false;
      status.textContent = fallbackMessage;
    } catch (err: any) {
      if (mine !== seq) return;
      if (layoutSelect.value !== "single") {
        logger.warn("Dual-camera capture unavailable:", err);
        layoutSelect.value = "single";
        await open(`Two cameras unavailable: ${err?.message || err}. Switched back to one camera.`);
        return;
      }
      release();
      status.textContent =
        err?.name === "NotAllowedError"
          ? "Camera access was blocked. Allow it in the browser's site settings, then try again."
          : `Camera unavailable: ${err?.message || err}`;
      panel.style.display = "none";
      openBtn.style.display = "";
    }
  }

  function close() {
    if (session) return; // never cut off a recording
    release();
    panel.style.display = "none";
    openBtn.style.display = "";
  }

  function setRecordingUI(recording: boolean) {
    startBtn.style.display = recording ? "none" : "";
    closeBtn.style.display = recording ? "none" : "";
    stopBtn.style.display = recording ? "" : "none";
    recBadge.style.display = recording ? "" : "none";
    options.classList.toggle("is-locked", recording);
    camSelect.disabled = secondSelect.disabled = layoutSelect.disabled = micSelect.disabled = framingSelect.disabled = mic.disabled = recording;
    bar.classList.toggle("is-recording", recording);
  }

  async function start() {
    if (session || !stream) return;
    const videoTrack = stream.getVideoTracks()[0];
    const audioTrack = stream.getAudioTracks()[0];
    if (!videoTrack || videoTrack.readyState !== "live") {
      status.textContent = "The camera stopped. Close it and open it again.";
      return;
    }
    if (layoutSelect.value !== "single"
      && (!secondStream?.getVideoTracks()[0] || secondStream.getVideoTracks()[0].readyState !== "live")) {
      status.textContent = "The second camera stopped. Close the camera and try again.";
      return;
    }
    try {
      // The preview's size is the frame as the camera delivers it, already
      // turned upright on phones, so crop from that
      const settings = videoTrack.getSettings();
      const width = preview.videoWidth || settings.width || 1280;
      const height = preview.videoHeight || settings.height || 720;
      const crop = cropFor(width, height, framing());
      const outW = crop ? crop.width : even(width);
      const outH = crop ? crop.height : even(height);

      // Prefer MP4/H.264 (plays everywhere); fall back to WebM
      const videoCodec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1", "vp8"], { width: outW, height: outH });
      if (!videoCodec) throw new Error("This browser can't encode video at this size.");
      const isMp4 = videoCodec === "avc" || videoCodec === "av1";
      const target = new BufferTarget();
      const output = new Output({ format: isMp4 ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(), target });

      const errorSources: Promise<void>[] = [];
      let audioSource: MediaStreamAudioTrackSource | undefined;
      let pump: ReturnType<typeof createFramePump> | undefined;
      const onError = (err: any) => {
        logger.error("Camera recording error:", err);
        status.textContent = `Recording error: ${err?.message || err}`;
        void stop();
      };
      const layout = layoutSelect.value as CameraLayout;
      if (layout === "single" && typeof (window as any).MediaStreamTrackProcessor !== "undefined") {
        // Read frames straight from the camera and let Mediabunny crop them
        const needsResize = !crop && (outW !== width || outH !== height);
        const videoSource = new MediaStreamVideoTrackSource(
          videoTrack as MediaStreamVideoTrack,
          {
            codec: videoCodec,
            bitrate: QUALITY_HIGH,
            contentHint: "motion",
            // If the phone is turned mid-recording the frames change shape; keep
            // the first frame's size and fit the rest inside it
            sizeChangeBehavior: "contain",
            ...(crop ? { transform: { crop } } : needsResize ? { transform: { width: outW, height: outH } } : {}),
          },
          { frameRate: FPS },
        );
        output.addVideoTrack(videoSource, { frameRate: FPS });
        errorSources.push(videoSource.errorPromise);
      } else {
        // Copy frames from the preview video, cropping as they're drawn
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const canvasSource = new CanvasSource(canvas, { codec: videoCodec, bitrate: QUALITY_HIGH, contentHint: "motion" });
        output.addVideoTrack(canvasSource, { frameRate: FPS });
        pump = createFramePump(preview, canvas, canvasSource, framing(), onError,
          layout === "single" ? undefined : { video: secondPreview, layout });
      }

      if (audioTrack) {
        const audioCodec = await getFirstEncodableAudioCodec(isMp4 ? ["aac", "opus"] : ["opus"]);
        if (audioCodec) {
          audioSource = new MediaStreamAudioTrackSource(audioTrack as MediaStreamAudioTrack, {
            codec: audioCodec,
            bitrate: 160_000,
          });
          output.addAudioTrack(audioSource);
          errorSources.push(audioSource.errorPromise);
        }
      }

      if (errorSources.length) Promise.race(errorSources).catch(onError);

      await output.start();
      const startedAt = performance.now();
      const showTime = () => {
        const elapsed = formatDuration((performance.now() - startedAt) / 1000).replace(/\.\d+$/, "");
        recBadge.textContent = `● REC ${elapsed}`;
        status.textContent = `● Recording ${elapsed}`;
      };
      session = {
        output,
        target,
        ext: isMp4 ? "mp4" : "webm",
        mime: isMp4 ? "video/mp4" : "video/webm",
        timer: window.setInterval(showTime, 250),
        pump,
        audioSource,
      };
      pump?.start();
      showTime();
      setRecordingUI(true);
      indicator.start(startedAt);
      logger.log(
        `Camera recording started: ${outW}x${outH}${crop ? ` (${framing()} crop of ${width}x${height})` : ""} @ ${FPS} fps, ${videoCodec}${pump ? " via canvas" : ""}${audioTrack ? " + mic" : ", no audio"}.`,
      );
      // The camera can be taken away (unplugged, another app, permission revoked)
      videoTrack.addEventListener("ended", () => void stop(), { once: true });
    } catch (err: any) {
      logger.error("Camera recording failed:", err);
      status.textContent = `Recording failed: ${err?.message || err}`;
    }
  }

  async function stop(reason = "") {
    if (!session || stopping) return;
    stopping = true;
    const s = session;
    clearInterval(s.timer);
    indicator.stop();
    status.textContent = "Finishing recording…";
    try {
      await s.pump?.stop();
      await s.output.finalize();
    } catch (err: any) {
      logger.error("Camera recording failed to finish:", err);
      status.textContent = `Recording failed: ${err?.message || err}`;
      return;
    } finally {
      session = null;
      stopping = false;
      setRecordingUI(false);
      // Done with the camera and mic however the recording ended (the editor
      // replaces this screen anyway), so the phone's camera / mic indicator goes off
      closeAudioSource(s.audioSource);
      close();
    }

    const buffer = s.target.buffer;
    if (!buffer) {
      status.textContent = "Recording was empty.";
      return;
    }
    const file = new File([buffer], `camera_${timestamp()}.${s.ext}`, { type: s.mime });
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = lastUrl;
    link.download = file.name;
    link.textContent = "Download recording";
    status.replaceChildren(`${reason ? `${reason} ` : ""}Recorded ${formatBytes(file.size)} — loaded below for editing. `, link);
    logger.log(`Camera recording finished: ${file.name}, ${formatBytes(file.size)}.`);
    await onCaptured(file);
  }

  openBtn.addEventListener("click", () => void open());
  closeBtn.addEventListener("click", close);
  startBtn.addEventListener("click", () => void start());
  stopBtn.addEventListener("click", () => void stop());
  camSelect.addEventListener("change", () => {
    write(CAMERA_KEY, camSelect.value);
    void open();
  });
  secondSelect.addEventListener("change", () => void open());
  layoutSelect.addEventListener("change", () => {
    const layout = layoutSelect.value as CameraLayout;
    if (layout !== "single" && secondStream) {
      stage.dataset.layout = layout;
    } else {
      void open();
    }
  });
  micSelect.addEventListener("change", () => {
    write(MIC_KEY, micSelect.value);
    void open();
  });
  mic.addEventListener("change", () => void open());
  framingSelect.addEventListener("change", () => {
    write(FRAMING_KEY, framingSelect.value);
    updateStage();
  });
  // Fires when the camera's frame size changes, e.g. a phone turned sideways
  preview.addEventListener("resize", updateStage);
  preview.addEventListener("loadedmetadata", updateStage);
  updateStage();

  return {
    /** Turns the camera off (unless it's recording), e.g. when a file is opened instead. */
    close,
  };
}

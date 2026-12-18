// UI wiring for the "Export Frame" panel in the video workspace: saves the frame
// under the player's playhead as PNG / JPEG / WebP, or hands it to the image
// editor. Frames are decoded from the source with Mediabunny (rotation applied,
// full resolution, crop box honored), not grabbed from the <video> element.

import { CanvasSink, VideoSampleSink, type Input } from "mediabunny";
import { logger } from "./logger";
import { saveFile } from "./outputFolder";
import { formatBytes } from "./shared";
import type { ToolkitRoot } from "./toolkitCore";
import { formatTimecode } from "./uiTimeline";

export interface FramePanelDeps {
  getInput(): Input | null;
  getFileName(): string | null;
  /** Crop box (or the full frame) in display pixels; null when no video is loaded. */
  getRegion(): { x: number; y: number; width: number; height: number } | null;
  /** True when the region is a crop box rather than the full frame. */
  isCropped(): boolean;
  /** The source player; its playhead picks the frame. */
  media: HTMLVideoElement;
  /** Opens a file in the matching workspace (the image editor for images). */
  openFile(file: File): Promise<void>;
}

type FrameFormat = "png" | "jpeg" | "webp";
const MIME: Record<FrameFormat, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };
const EXT: Record<FrameFormat, string> = { png: "png", jpeg: "jpg", webp: "webp" };

/** Canvas encoders fall back to PNG for types they lack (WebP on older Safari). */
function canEncode(mime: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  return canvas.toDataURL(mime).startsWith(`data:${mime}`);
}

// The <video> playhead can sit a hair before a frame's start after a seek; nudge into the frame.
const EPSILON = 0.001;

export function createFramePanel(root: ToolkitRoot, deps: FramePanelDeps) {
  const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  const timeOut = $<HTMLOutputElement>("frame-time");
  const prevBtn = $<HTMLButtonElement>("frame-step-prev");
  const nextBtn = $<HTMLButtonElement>("frame-step-next");
  const qualityField = $<HTMLElement>("frame-quality-field");
  const qualityIn = $<HTMLInputElement>("frame-quality");
  const cropNote = $<HTMLElement>("frame-crop-note");
  const saveBtn = $<HTMLButtonElement>("frame-save-btn");
  const editBtn = $<HTMLButtonElement>("frame-edit-btn");
  const status = $<HTMLElement>("frame-status");
  const formatInputs = [...root.querySelectorAll<HTMLInputElement>('input[name="frame-format"]')];

  const webp = formatInputs.find((i) => i.value === "webp");
  if (webp && !canEncode(MIME.webp)) {
    webp.disabled = true;
    webp.closest("label")?.setAttribute("title", "This browser can't encode WebP");
  }

  const getFormat = () => (formatInputs.find((i) => i.checked)?.value ?? "png") as FrameFormat;
  const syncQuality = () => (qualityField.hidden = getFormat() === "png");
  formatInputs.forEach((i) => i.addEventListener("change", syncQuality));
  syncQuality();

  const playhead = () => deps.media.currentTime || 0;
  const updateTime = () => {
    timeOut.textContent = formatTimecode(playhead(), 3);
    cropNote.hidden = !deps.isCropped();
  };
  ["timeupdate", "seeked", "loadedmetadata"].forEach((e) => deps.media.addEventListener(e, updateTime));
  // The crop switch / box can change while the panel is open
  root.getElementById("panel-frame")?.addEventListener("toggle", updateTime);

  let busy = false;
  function setBusy(on: boolean) {
    busy = on;
    saveBtn.disabled = editBtn.disabled = prevBtn.disabled = nextBtn.disabled = on;
  }

  async function primaryTrack() {
    const track = await deps.getInput()?.getPrimaryVideoTrack();
    if (!track) throw new Error("This file has no video track.");
    return track;
  }

  /** Moves the player onto the previous / next decoded frame (exact, also for variable frame rates). */
  async function step(direction: -1 | 1) {
    if (busy || !deps.getInput()) return;
    setBusy(true);
    try {
      deps.media.pause();
      const sink = new VideoSampleSink(await primaryTrack());
      const current = await sink.getSample(playhead() + EPSILON);
      if (!current) return;
      const { timestamp, duration } = current;
      current.close();
      let target: number | null = null;
      if (direction === 1) {
        const next = await sink.getSample(timestamp + duration + EPSILON);
        if (next) {
          if (next.timestamp > timestamp) target = next.timestamp + next.duration / 2;
          next.close();
        }
      } else if (timestamp > 0) {
        const prev = await sink.getSample(timestamp - EPSILON);
        if (prev) {
          if (prev.timestamp < timestamp) target = prev.timestamp + prev.duration / 2;
          prev.close();
        }
      }
      // Seek to the frame's middle so every browser shows that frame
      if (target !== null) deps.media.currentTime = target;
    } catch (error) {
      logger.warn("Frame step failed:", error);
    } finally {
      setBusy(false);
    }
  }

  async function capture(time: number, format: FrameFormat) {
    const region = deps.getRegion();
    if (!region) throw new Error("Please load a video first.");
    const sink = new CanvasSink(await primaryTrack(), {
      crop: { left: region.x, top: region.y, width: region.width, height: region.height },
      width: region.width,
      height: region.height,
      fit: "fill",
    });
    const frame = await sink.getCanvas(time + EPSILON);
    if (!frame) throw new Error("No frame at this position.");
    const canvas = frame.canvas;
    const quality = Math.min(1, Math.max(0.1, (parseInt(qualityIn.value) || 92) / 100));
    const blob =
      canvas instanceof HTMLCanvasElement
        ? await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the frame."))), MIME[format], quality),
          )
        : await canvas.convertToBlob({ type: MIME[format], quality });
    return { blob, width: canvas.width, height: canvas.height, timestamp: frame.timestamp };
  }

  function fileName(time: number, format: FrameFormat) {
    const base = (deps.getFileName() ?? "video").replace(/\.[^.]+$/, "");
    const stamp = formatTimecode(time, 3).replace(/[:.]/g, "-");
    return `${base}_frame_${stamp}.${EXT[format]}`;
  }

  async function run(mode: "save" | "edit") {
    if (busy) return;
    if (!deps.getInput()) {
      alert("Please load a video first.");
      return;
    }
    deps.media.pause();
    const time = playhead();
    const format = getFormat();
    const name = fileName(time, format);
    setBusy(true);
    status.style.color = "";
    status.textContent = "Decoding frame…";
    // Start the save inside the click (an output folder may need it to reconnect); the blob follows
    const result = capture(time, format);
    try {
      if (mode === "save") {
        await saveFile(
          result.then((r) => r.blob),
          name,
        );
        const r = await result;
        status.textContent = `Saved ${name} (${r.width}×${r.height}, ${formatBytes(r.blob.size)}).`;
        logger.log(`🖼️ Exported frame: ${name} (${r.width}×${r.height}, ${formatBytes(r.blob.size)}).`);
      } else {
        const r = await result;
        status.textContent = "";
        logger.log(`🖼️ Sending ${name} to the image editor.`);
        await deps.openFile(new File([r.blob], name, { type: r.blob.type }));
      }
    } catch (error: any) {
      logger.error("Frame export failed: ", error);
      status.style.color = "var(--pico-del-color, #c0392b)";
      status.textContent = `Frame export failed: ${error?.message || error}`;
    } finally {
      setBusy(false);
    }
  }

  prevBtn.addEventListener("click", () => void step(-1));
  nextBtn.addEventListener("click", () => void step(1));
  saveBtn.addEventListener("click", () => void run("save"));
  editBtn.addEventListener("click", () => void run("edit"));

  return {
    /** Call after a video has loaded. */
    onVideoLoaded() {
      status.textContent = "";
      updateTime();
    },
  };
}

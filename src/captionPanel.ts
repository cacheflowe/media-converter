// UI wiring for the "Captions" panel in the video workspace: transcribe with
// Whisper, list the captions (click one to jump there), download subtitles, and
// preview the burned-in style over the player. The work is done in
// transcribe.ts (speech-to-text) and captions.ts (grouping, drawing, export
// hook); this module only reads the page's controls and the workspace state it
// needs through `deps`.

import type { Input } from "mediabunny";
import {
  drawCaption,
  findCue,
  groupCaptions,
  HIGHLIGHT_COLORS,
  toSrt,
  toVtt,
  type CaptionCue,
  type CaptionStyle,
} from "./captions";
import type { ToolkitRoot } from "./toolkitCore";
import { transcribeTrack, type CaptionWord, type WhisperModelId } from "./transcribe";

export interface CaptionPanelDeps {
  getInput(): Input | null;
  getFileName(): string | null;
  /** The source player; the caption preview is drawn over it. */
  video: HTMLVideoElement;
  /**
   * The part of the source frame the export keeps (the crop box, or the whole
   * frame) and the whole frame's size, in source pixels. Null with no video.
   */
  getFrame(): { region: { x: number; y: number; width: number; height: number }; width: number; height: number } | null;
}

const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export function createCaptionPanel(root: ToolkitRoot, deps: CaptionPanelDeps) {
  const get = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id);
    if (!el) throw new Error(`DOM element not found: #${id}`);
    return el as T;
  };
  const modelSelect = get<HTMLSelectElement>("caption-model");
  const languageSelect = get<HTMLSelectElement>("caption-language");
  const transcribeBtn = get<HTMLButtonElement>("caption-transcribe");
  const cancelBtn = get<HTMLButtonElement>("caption-cancel");
  const progress = get<HTMLProgressElement>("caption-progress");
  const status = get<HTMLElement>("caption-status");
  const results = get<HTMLElement>("caption-results");
  const burn = get<HTMLInputElement>("caption-burn");
  const position = get<HTMLSelectElement>("caption-position");
  const size = get<HTMLSelectElement>("caption-size");
  const color = get<HTMLSelectElement>("caption-color");
  const uppercase = get<HTMLInputElement>("caption-uppercase");
  const summary = get<HTMLElement>("caption-summary");
  const srtBtn = get<HTMLButtonElement>("caption-download-srt");
  const vttBtn = get<HTMLButtonElement>("caption-download-vtt");
  const list = get<HTMLOListElement>("caption-list");
  const { video } = deps;

  let words: CaptionWord[] = [];
  let cues: CaptionCue[] = [];
  let running = false;
  let cancelRequested = false;
  // Bumped when a new video loads, so a transcription of the old one is dropped
  let generation = 0;

  function getStyle(): CaptionStyle {
    return {
      position: position.value as CaptionStyle["position"],
      size: size.value as CaptionStyle["size"],
      highlight: HIGHLIGHT_COLORS[color.value] ?? null,
      uppercase: uppercase.checked,
    };
  }

  // --- Preview over the player ---
  // A canvas over the video (below the crop overlay) draws the caption at the
  // player's position with the same function the export uses. It ignores the
  // pointer, so the player's controls keep working.
  const overlay = document.createElement("canvas");
  overlay.className = "caption-overlay";
  video.after(overlay);
  const overlayCtx = overlay.getContext("2d")!;
  let activeRow: HTMLElement | null = null;

  function render() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(video.clientWidth * dpr);
    const h = Math.round(video.clientHeight * dpr);
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    overlayCtx.clearRect(0, 0, w, h);
    const t = video.currentTime;
    const cue = cues.length ? findCue(cues, t) : null;

    const row = cue ? (list.children[cues.indexOf(cue)] as HTMLElement | undefined) ?? null : null;
    if (row !== activeRow) {
      activeRow?.classList.remove("active");
      row?.classList.add("active");
      activeRow = row;
    }

    const frame = deps.getFrame();
    if (!cue || !burn.checked || !frame || !w) return;
    const scale = w / frame.width;
    const { region } = frame;
    drawCaption(
      overlayCtx,
      { x: region.x * scale, y: region.y * scale, width: region.width * scale, height: region.height * scale },
      cue,
      t,
      getStyle(),
    );
  }

  let raf = 0;
  const tick = () => {
    render();
    raf = video.paused ? 0 : requestAnimationFrame(tick);
  };
  const onPlay = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const events = ["seeked", "timeupdate", "pause", "loadedmetadata"] as const;
  video.addEventListener("play", onPlay);
  events.forEach((ev) => video.addEventListener(ev, render));
  const resizeObserver = new ResizeObserver(render);
  resizeObserver.observe(video);
  [burn, position, size, color, uppercase].forEach((el) => el.addEventListener("change", render));

  // --- Results ---
  function showResults() {
    cues = groupCaptions(words);
    results.style.display = cues.length ? "" : "none";
    summary.textContent = `${words.length} words, ${cues.length} captions`;
    list.replaceChildren(
      ...cues.map((cue) => {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.innerHTML = `<span class="caption-time"></span> <span class="caption-text"></span>`;
        (button.firstElementChild as HTMLElement).textContent = formatTime(cue.start);
        (button.lastElementChild as HTMLElement).textContent = cue.words.map((w) => w.text).join(" ");
        button.addEventListener("click", () => {
          video.pause();
          video.currentTime = cue.start;
        });
        li.append(button);
        return li;
      }),
    );
    activeRow = null;
    render();
  }

  function download(text: string, ext: string, mime: string) {
    const base = (deps.getFileName() ?? "captions").replace(/\.[^.]+$/, "");
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${base}.${ext}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  srtBtn.addEventListener("click", () => download(toSrt(cues), "srt", "application/x-subrip"));
  vttBtn.addEventListener("click", () => download(toVtt(cues), "vtt", "text/vtt"));

  // --- Transcription ---
  function setRunning(on: boolean) {
    running = on;
    transcribeBtn.disabled = on;
    cancelBtn.style.display = on ? "" : "none";
    progress.style.display = on ? "" : "none";
    modelSelect.disabled = languageSelect.disabled = on;
  }

  async function transcribe() {
    const input = deps.getInput();
    if (!input || running) return;
    const myGeneration = generation;
    const isCancelled = () => cancelRequested || myGeneration !== generation;
    cancelRequested = false;
    setRunning(true);
    progress.removeAttribute("value"); // indeterminate until there's a fraction
    const started = performance.now();
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track) {
        status.textContent = "This video has no audio to transcribe.";
        return;
      }
      if (!(await track.canDecode())) {
        status.textContent = "This browser can't decode this video's audio.";
        return;
      }
      const result = await transcribeTrack(track, {
        model: modelSelect.value as WhisperModelId,
        language: languageSelect.value || null,
        isCancelled,
        onProgress: (message, fraction) => {
          if (isCancelled()) return;
          status.textContent = message;
          if (fraction !== undefined) progress.value = fraction;
          else progress.removeAttribute("value");
        },
      });
      if (myGeneration !== generation) return;
      if (!result) {
        status.textContent = "Transcription cancelled.";
        return;
      }
      words = result;
      showResults();
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      status.textContent = words.length ? `Transcribed in ${seconds}s.` : "No speech found.";
      console.log(`💬 Transcribed ${words.length} words into ${cues.length} captions in ${seconds}s.`);
    } catch (err: any) {
      console.error("Transcription failed:", err);
      if (myGeneration === generation) status.textContent = `Transcription failed: ${err?.message || err}`;
    } finally {
      if (myGeneration === generation) setRunning(false);
    }
  }
  transcribeBtn.addEventListener("click", () => void transcribe());
  cancelBtn.addEventListener("click", () => {
    cancelRequested = true;
    status.textContent = "Cancelling…";
  });

  function reset() {
    generation++;
    cancelRequested = true;
    words = [];
    cues = [];
    list.replaceChildren();
    results.style.display = "none";
    status.textContent = "";
    setRunning(false);
    render();
  }

  return {
    /** Captions and style for the export, or null when there's nothing to burn in. */
    getBurnIn(): { cues: CaptionCue[]; style: CaptionStyle } | null {
      return burn.checked && cues.length ? { cues, style: getStyle() } : null;
    },
    onVideoLoaded: reset,
    dispose: reset,
  };
}

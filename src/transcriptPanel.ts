import { logger } from "./logger";
import type { Input } from "mediabunny";
import type { ToolkitRoot } from "./toolkitCore";
import { transcribeTrackTranscript, type WhisperModelId } from "./transcribe";
import { groupCaptions, toVtt } from "./captions";

export function createTranscriptPanel(
  root: ToolkitRoot,
  prefix: "audio" | "video",
  deps: { getInput(): Input | null; getFileName(): string | null },
  transcribe = transcribeTrackTranscript,
) {
  const get = <T extends HTMLElement>(name: string): T => {
    const id = `${prefix}-transcript-${name}`;
    const element = root.getElementById(id);
    if (!element) throw new Error(`DOM element not found: #${id}`);
    return element as T;
  };
  const model = get<HTMLSelectElement>("model");
  const language = get<HTMLSelectElement>("language");
  const includeVtt = get<HTMLInputElement>("include-vtt");
  const start = get<HTMLButtonElement>("start");
  const cancel = get<HTMLButtonElement>("cancel");
  const progress = get<HTMLProgressElement>("progress");
  const status = get<HTMLElement>("status");
  const download = get<HTMLAnchorElement>("download");
  const downloadVtt = get<HTMLAnchorElement>("download-vtt");
  let generation = 0;
  let cancelled = false;
  let running = false;
  let url: string | null = null;
  let vttUrl: string | null = null;

  function clearDownload() {
    if (url) URL.revokeObjectURL(url);
    if (vttUrl) URL.revokeObjectURL(vttUrl);
    url = null;
    vttUrl = null;
    download.removeAttribute("href");
    downloadVtt.removeAttribute("href");
    download.style.display = "none";
    downloadVtt.style.display = "none";
  }

  function setRunning(value: boolean) {
    running = value;
    start.disabled = model.disabled = language.disabled = includeVtt.disabled = value;
    cancel.style.display = value ? "" : "none";
    progress.style.display = value ? "" : "none";
  }

  function reset() {
    generation++;
    cancelled = true;
    clearDownload();
    status.textContent = "";
    setRunning(false);
  }

  start.addEventListener("click", async () => {
    if (running) return;
    const input = deps.getInput();
    const filename = deps.getFileName();
    if (!input || !filename) {
      status.textContent = "Load a media file first.";
      return;
    }
    const run = generation;
    const withVtt = includeVtt.checked;
    cancelled = false;
    const isCancelled = () => cancelled || generation !== run;
    clearDownload();
    setRunning(true);
    progress.removeAttribute("value");
    status.textContent = "Checking audio…";
    try {
      const track = await input.getPrimaryAudioTrack();
      if (isCancelled()) return;
      if (!track) throw new Error("This file has no audio track.");
      const canDecode = await track.canDecode();
      if (isCancelled()) return;
      if (!canDecode) throw new Error("This browser can't decode this audio.");
      const result = await transcribe(track, {
        model: model.value as WhisperModelId,
        language: language.value || null,
        isCancelled,
        onProgress: (message, fraction) => {
          if (isCancelled()) return;
          status.textContent = message;
          if (fraction === undefined) progress.removeAttribute("value");
          else progress.value = fraction;
        },
      }, withVtt);
      if (generation !== run) return;
      if (cancelled || result === null) {
        status.textContent = "Transcription cancelled.";
      } else if (!result.text.trim()) {
        status.textContent = "No speech found.";
      } else {
        const cues = withVtt ? groupCaptions(result.words) : [];
        if (withVtt && !cues.length) throw new Error("Whisper did not return word timestamps for the transcript.");
        const base = filename.replace(/\.[^.]+$/, "");
        url = URL.createObjectURL(new Blob([result.text + "\n"], { type: "text/plain;charset=utf-8" }));
        download.href = url;
        download.download = `${base}_transcript.txt`;
        download.style.display = "";
        if (withVtt) {
          vttUrl = URL.createObjectURL(new Blob([toVtt(cues)], { type: "text/vtt;charset=utf-8" }));
          downloadVtt.href = vttUrl;
          downloadVtt.download = `${base}_transcript.vtt`;
          downloadVtt.style.display = "";
        }
        status.textContent = "Transcript ready.";
      }
    } catch (error) {
      if (generation !== run) return;
      clearDownload();
      logger.error("Transcript export failed:", error);
      status.textContent = cancelled
        ? "Transcription cancelled."
        : `Transcription failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      if (generation === run) setRunning(false);
    }
  });

  cancel.addEventListener("click", () => {
    cancelled = true;
    status.textContent = "Cancelling…";
  });
  return { reset };
}

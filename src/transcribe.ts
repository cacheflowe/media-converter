// Speech-to-text with Whisper, run in the browser through transformers.js
// (ONNX, WebGPU when available). Produces word-level timestamps in source time,
// which the captions use for word-by-word highlighting.
//
// The audio is decoded once, mixed to mono and downsampled to Whisper's 16 kHz
// as it streams in (so even long recordings stay at ~230 MB per hour), placing
// each chunk by its timestamp so times line up with the video. It is then cut
// into <= 30 s segments (Whisper's window) at the quietest moment near each cut,
// so words aren't split, and transcribed segment by segment, which gives
// progress and a chance to cancel between segments. Near-silent segments are
// skipped: Whisper tends to invent text ("Thank you.") for silence.

import { logger } from "./logger";
import { AudioSampleSink } from "mediabunny";
import type { InputAudioTrack } from "mediabunny";
import type { ModelProgress } from "./onnxRuntime";
import { getOrtBackend } from "./onnxRuntime";
import { fitWordsToSpeech, loudnessEnvelope } from "./transcriptEdit";

export type CaptionWord = { text: string; start: number; end: number };

export type WhisperModelId = "base" | "small";

export interface TranscriptionOptions {
  model: WhisperModelId;
  language: string | null;
  onProgress: ModelProgress;
  isCancelled: () => boolean;
  /** Receives the decoded audio (mono, indexed from source time 0), e.g. to find pauses. */
  onAudio?: (pcm: Float32Array, sampleRate: number) => void;
}

/** Multilingual, word-timestamp exports of Whisper, pinned to a commit. */
export const WHISPER_MODELS: Record<WhisperModelId, { repo: string; revision: string; label: string }> = {
  base: {
    repo: "onnx-community/whisper-base_timestamped",
    revision: "608c49e61301901684bc36cac8f74b95ff6b5a8e",
    label: "Whisper base",
  },
  small: {
    repo: "onnx-community/whisper-small_timestamped",
    revision: "65caa70f294b46e1c33ff820aae6b16d048ab818",
    label: "Whisper small",
  },
};

const SAMPLE_RATE = 16_000;
const MAX_SEGMENT_SECONDS = 28; // under Whisper's 30 s window, with room for the search below
const MIN_SEGMENT_SECONDS = 18; // where the search for a quiet cut point starts
const QUIET_WINDOW_SECONDS = 0.3;
const SILENT_SEGMENT_RMS = 0.003; // about -50 dBFS

type Transcriber = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

const pipelines = new Map<WhisperModelId, Promise<Transcriber>>();

/**
 * Phones get the CPU (WASM) backend even when they offer WebGPU: building the
 * WebGPU session (fp32 encoder + 4-bit decoder) on a phone GPU can hang or
 * run out of memory without an error, which left the panel stuck at "100%".
 * The 8-bit CPU weights are smaller and load dependably there.
 */
async function pickDevice(): Promise<"webgpu" | "wasm"> {
  if (window.matchMedia?.("(pointer: coarse)").matches) return "wasm";
  return getOrtBackend();
}

async function createPipeline(model: WhisperModelId, device: "webgpu" | "wasm", onProgress: ModelProgress) {
  const { pipeline } = await import("@huggingface/transformers");
  const spec = WHISPER_MODELS[model];
  let downloaded = false;
  const started = performance.now();
  const asr = await pipeline("automatic-speech-recognition", spec.repo, {
    revision: spec.revision,
    device,
    // fp32 encoder + 4-bit decoder is the recommended WebGPU mix for Whisper;
    // the CPU uses the smaller 8-bit weights for both
    dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
    progress_callback: (info: any) => {
      if (info.status !== "progress_total" || !info.total || downloaded) return;
      if (info.progress >= 100) {
        // Downloaded (or read from the cache); building the model can take a while
        downloaded = true;
        onProgress(`Preparing ${spec.label} (${device === "webgpu" ? "GPU" : "CPU"})… this can take a minute the first time`);
      } else {
        onProgress(`Downloading ${spec.label}… ${Math.round(info.progress)}%`, info.progress / 100);
      }
    },
  });
  logger.log(`💬 ${spec.label} ready on ${device} in ${((performance.now() - started) / 1000).toFixed(1)}s.`);
  return asr as unknown as Transcriber;
}

async function loadTranscriber(model: WhisperModelId, onProgress: ModelProgress): Promise<Transcriber> {
  let promise = pipelines.get(model);
  if (!promise) {
    promise = (async () => {
      const device = await pickDevice();
      try {
        return await createPipeline(model, device, onProgress);
      } catch (err) {
        if (device !== "webgpu") throw err;
        // Some GPUs can't run the model; the CPU always can (slower)
        logger.warn("💬 Whisper failed on WebGPU, retrying on the CPU:", err);
        return createPipeline(model, "wasm", onProgress);
      }
    })();
    pipelines.set(model, promise);
    // A failed load (e.g. offline) shouldn't stick
    promise.catch(() => pipelines.delete(model));
  }
  return promise;
}

/**
 * The track's audio as 16 kHz mono, indexed from source time 0 (sample i is at
 * i / 16000 s). Gaps between decoded chunks stay silent, as they do in playback.
 */
async function decodeMono16k(track: InputAudioTrack, isCancelled: () => boolean): Promise<Float32Array | null> {
  const duration = await track.computeDuration();
  let out = new Float32Array(Math.ceil(duration * SAMPLE_RATE) + SAMPLE_RATE);
  let used = 0;
  const sink = new AudioSampleSink(track);
  for await (const sample of sink.samples()) {
    if (isCancelled()) {
      sample.close();
      return null;
    }
    const rate = sample.sampleRate;
    const frames = sample.numberOfFrames;
    const channels = sample.numberOfChannels;
    const mono = new Float32Array(frames);
    const plane = new Float32Array(frames);
    for (let c = 0; c < channels; c++) {
      sample.copyTo(plane, { planeIndex: c, format: "f32-planar" });
      for (let i = 0; i < frames; i++) mono[i] += plane[i] / channels;
    }
    // Box-filter downsample: each output sample averages the input samples
    // around it, which doubles as a simple anti-aliasing filter
    const ratio = rate / SAMPLE_RATE;
    const firstOut = Math.max(0, Math.ceil(sample.timestamp * SAMPLE_RATE));
    const lastOut = Math.floor((sample.timestamp + frames / rate) * SAMPLE_RATE) - 1;
    if (lastOut >= out.length) {
      const grown = new Float32Array(lastOut + SAMPLE_RATE);
      grown.set(out);
      out = grown;
    }
    for (let o = firstOut; o <= lastOut; o++) {
      const center = (o / SAMPLE_RATE - sample.timestamp) * rate;
      const from = Math.max(0, Math.floor(center - ratio / 2));
      const to = Math.min(frames, Math.max(from + 1, Math.ceil(center + ratio / 2)));
      let sum = 0;
      for (let i = from; i < to; i++) sum += mono[i];
      out[o] = sum / (to - from);
    }
    used = Math.max(used, lastOut + 1);
    sample.close();
  }
  return out.subarray(0, used);
}

function rms(pcm: Float32Array, from: number, to: number) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += pcm[i] * pcm[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** Segment boundaries (sample indices), each segment at most MAX_SEGMENT_SECONDS, cut at the quietest spot. */
function segmentBounds(pcm: Float32Array): [number, number][] {
  const bounds: [number, number][] = [];
  const max = MAX_SEGMENT_SECONDS * SAMPLE_RATE;
  const min = MIN_SEGMENT_SECONDS * SAMPLE_RATE;
  const win = Math.round(QUIET_WINDOW_SECONDS * SAMPLE_RATE);
  const step = Math.round(win / 3);
  let start = 0;
  while (start < pcm.length) {
    if (pcm.length - start <= max) {
      bounds.push([start, pcm.length]);
      break;
    }
    let best = start + max;
    let bestLevel = Infinity;
    for (let at = start + min; at + win <= start + max; at += step) {
      const level = rms(pcm, at, at + win);
      if (level < bestLevel) {
        bestLevel = level;
        best = at + Math.round(win / 2);
      }
    }
    bounds.push([start, best]);
    start = best;
  }
  return bounds;
}

/** Turns Whisper's word chunks into trimmed words with absolute times. */
/**
 * Whisper's word timestamps (from its attention weights) tend to land a little
 * after the word is heard, so captions read as lagging. Shift them this much
 * earlier; the caption editor's "Shift all" fine-tunes it per video.
 */
const WORD_LEAD_SECONDS = 0.15;

function toWords(chunks: { text: string; timestamp: [number, number | null] }[], offset: number, segmentEnd: number): CaptionWord[] {
  const words: CaptionWord[] = [];
  for (const chunk of chunks) {
    const text = chunk.text.trim();
    if (!text) continue;
    const start = Math.max(0, offset + chunk.timestamp[0] - WORD_LEAD_SECONDS);
    const end = Math.min(segmentEnd, offset + (chunk.timestamp[1] ?? chunk.timestamp[0] + 0.3) - WORD_LEAD_SECONDS);
    words.push({ text, start, end: Math.max(end, start + 0.05) });
  }
  return words;
}

/**
 * Transcribes the whole track (not just a trimmed part, so trims can change
 * afterwards without transcribing again). Returns null when cancelled.
 */
export async function transcribeTrack(
  track: InputAudioTrack,
  opts: TranscriptionOptions,
): Promise<CaptionWord[] | null> {
  const result = await transcribeAudio(() => decodeMono16k(track, opts.isCancelled), opts, true);
  return result?.words ?? null;
}

/** Transcribes the original audio track, optionally including word timestamps. */
export async function transcribeTrackTranscript(
  track: InputAudioTrack,
  opts: TranscriptionOptions,
  wordTimestamps: boolean,
): Promise<{ text: string; words: CaptionWord[] } | null> {
  return transcribeAudio(() => decodeMono16k(track, opts.isCancelled), opts, wordTimestamps, wordTimestamps);
}

export async function audioBufferToMono16k(buffer: AudioBuffer): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, Math.ceil(buffer.duration * SAMPLE_RATE), SAMPLE_RATE);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  const rendered = await context.startRendering();
  return rendered.getChannelData(0);
}

export async function transcribeAudioBuffer(buffer: AudioBuffer, opts: TranscriptionOptions) {
  const result = await transcribeAudio(() => audioBufferToMono16k(buffer), opts, true);
  return result?.words ?? null;
}

async function transcribeAudio(
  decode: () => Promise<Float32Array | null>,
  opts: TranscriptionOptions,
  wordTimestamps: boolean,
  requireTimestamps = false,
): Promise<{ words: CaptionWord[]; text: string } | null> {
  const { model, language, onProgress, isCancelled } = opts;
  if (isCancelled()) return null;
  const transcriber = await loadTranscriber(model, onProgress);
  if (isCancelled()) return null;

  onProgress("Decoding audio…");
  const pcm = await decode();
  if (!pcm || isCancelled()) return null;
  opts.onAudio?.(pcm, SAMPLE_RATE);

  const segments = segmentBounds(pcm);
  const words: CaptionWord[] = [];
  const text: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    if (isCancelled()) return null;
    onProgress(`Transcribing… ${Math.round((i / segments.length) * 100)}%`, i / segments.length);
    const [from, to] = segments[i];
    if (rms(pcm, from, to) < SILENT_SEGMENT_RMS) continue;
    const result = await transcriber(pcm.slice(from, to), {
      return_timestamps: wordTimestamps ? "word" : false,
      task: "transcribe",
      ...(language ? { language } : {}),
    });
    if (isCancelled()) return null;
    if (wordTimestamps) {
      const segmentWords = toWords(result.chunks ?? [], from / SAMPLE_RATE, to / SAMPLE_RATE);
      if (requireTimestamps && result.text.trim() && !segmentWords.length) {
        throw new Error("Whisper did not return word timestamps for part of the transcript.");
      }
      words.push(...segmentWords);
    }
    if (result.text.trim()) text.push(result.text.trim());
  }
  onProgress("Transcribing… 100%", 1);
  return { words: words.length ? fitWordsToSpeech(words, loudnessEnvelope(pcm, SAMPLE_RATE)) : words, text: text.join("\n") };
}

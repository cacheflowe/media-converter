import { logger } from "./logger";
import { AudioSample, BufferTarget, Conversion, Input, Output, WavOutputFormat } from "mediabunny";
import { createEditedAudioProcess, type AudioSpeedMode } from "./audioStretch";
import type { TimeRange } from "./sectionJoin";

export const MIX_SAMPLE_RATE = 48_000;

export interface AudioMixSettings {
  mode: "replace" | "mix";
  originalVolume: number;
  addedVolume: number;
  trimStart: number;
  trimEnd: number;
  offset: number;
  fadeIn: number;
  fadeOut: number;
}

export interface VideoAudioTimeline {
  input: Input;
  ranges: TimeRange[] | null;
  speed: number;
  speedAudio: AudioSpeedMode | "remove";
  duration: number;
}

export function validateAudioMix(settings: AudioMixSettings, addedDuration: number, outputDuration: number) {
  const { originalVolume, addedVolume, trimStart, trimEnd, offset, fadeIn, fadeOut } = settings;
  if (![originalVolume, addedVolume, trimStart, trimEnd, offset, fadeIn, fadeOut, addedDuration, outputDuration]
    .every(Number.isFinite)) {
    throw new Error("Audio settings must contain valid numbers.");
  }
  if (originalVolume < 0 || originalVolume > 1 || addedVolume < 0 || addedVolume > 1) {
    throw new Error("Audio volumes must be between 0% and 100%.");
  }
  if (trimStart < 0 || trimEnd <= trimStart || trimEnd > addedDuration + 1 / MIX_SAMPLE_RATE) {
    throw new Error("Choose an audio trim end after its start, within the imported file.");
  }
  if (offset < 0 || offset >= outputDuration) {
    throw new Error("Place the added audio before the end of the edited video.");
  }
  const audibleDuration = Math.min(trimEnd - trimStart, outputDuration - offset);
  if (fadeIn < 0 || fadeOut < 0 || fadeIn + fadeOut > audibleDuration + 1 / MIX_SAMPLE_RATE) {
    throw new Error(`The fades must fit within the ${audibleDuration.toFixed(2)} seconds of added audio in the video.`);
  }
}

/**
 * Puts silence in the gaps between audio samples, from time 0 on: a WAV just joins
 * packets, which would close them up. For a conversion's `process` hook, at its sample rate.
 */
export function createGapFiller() {
  let written = 0;
  return (samples: AudioSample[]): AudioSample[] => samples.flatMap((sample) => {
    const { sampleRate, numberOfChannels } = sample;
    const first = Math.max(0, Math.round(sample.timestamp * sampleRate));
    const missing = first - written;
    const gap = missing > 0 ? [new AudioSample({
      data: new Float32Array(missing * numberOfChannels),
      format: "f32-planar",
      numberOfChannels,
      sampleRate,
      timestamp: written / sampleRate,
    })] : [];
    written = first + sample.numberOfFrames;
    return [...gap, sample];
  });
}

export async function decodeMixAudio(
  input: Input,
  signal: AbortSignal,
  timeline?: VideoAudioTimeline,
): Promise<AudioBuffer> {
  signal.throwIfAborted();
  const track = await input.getPrimaryAudioTrack();
  if (!track || !await track.canDecode()) throw new Error("This file has no audio track the browser can decode.");
  const target = new BufferTarget();
  const output = new Output({ format: new WavOutputFormat(), target });
  const ranges = timeline?.ranges;
  const edited = timeline
    ? createEditedAudioProcess(ranges ?? null, timeline.speed === 1 ? null : timeline.speed,
      timeline.speedAudio === "remove" ? "stretch" : timeline.speedAudio)
    : undefined;
  const fillGaps = createGapFiller();
  let heard = false;
  const start = ranges?.[0].start ?? (timeline ? Math.max(0, await input.getFirstTimestamp()) : undefined);
  const conversion = await Conversion.init({
    input,
    output,
    tracks: "primary",
    video: { discard: true },
    audio: {
      codec: "pcm-f32",
      forceTranscode: true,
      sampleRate: MIX_SAMPLE_RATE,
      numberOfChannels: 2,
      process: timeline ? async (sample) => {
        const kept = edited ? await edited(sample) : sample;
        if (!kept) return null;
        const out = fillGaps(Array.isArray(kept) ? kept : [kept]);
        heard ||= out.length > 0;
        return out;
      } : undefined,
    },
    trim: timeline ? { start, end: ranges ? ranges[ranges.length - 1].end : undefined } : undefined,
  });
  if (!conversion.isValid) throw new Error("This browser cannot prepare this audio file for mixing.");
  const cancel = () => { void conversion.cancel().catch((error: unknown) => logger.error("Audio cancellation failed:", error)); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    await conversion.execute();
    signal.throwIfAborted();
    if (timeline && !heard) {
      return new AudioBuffer({ numberOfChannels: 2, length: 1, sampleRate: MIX_SAMPLE_RATE });
    }
    if (!target.buffer) throw new Error("Audio preparation produced no samples.");
    const context = new OfflineAudioContext(2, 1, MIX_SAMPLE_RATE);
    const buffer = await context.decodeAudioData(target.buffer);
    signal.throwIfAborted();
    return buffer;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (output.state !== "finalized" && output.state !== "canceled") await output.cancel();
  }
}

/** Both preview and export consume this exact PCM mix, including clipping and fades. */
export async function renderAudioMix(
  added: AudioBuffer,
  settings: AudioMixSettings,
  timeline: VideoAudioTimeline,
  signal: AbortSignal,
  onStatus: (message: string) => void,
): Promise<{ buffer: AudioBuffer; clipped: boolean }> {
  validateAudioMix(settings, added.duration, timeline.duration);
  let original: AudioBuffer | null = null;
  if (settings.mode === "mix" && settings.originalVolume > 0
    && (timeline.speed === 1 || timeline.speedAudio !== "remove")
    && await timeline.input.getPrimaryAudioTrack()) {
    onStatus("Preparing the video's original audio...");
    original = await decodeMixAudio(timeline.input, signal, timeline);
  }
  signal.throwIfAborted();
  onStatus("Mixing audio...");
  const frames = Math.round(timeline.duration * MIX_SAMPLE_RATE);
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: frames, sampleRate: MIX_SAMPLE_RATE });
  const offset = Math.round(settings.offset * MIX_SAMPLE_RATE);
  const start = Math.round(settings.trimStart * MIX_SAMPLE_RATE);
  const length = Math.min(Math.round((settings.trimEnd - settings.trimStart) * MIX_SAMPLE_RATE), frames - offset);
  const fadeIn = Math.round(settings.fadeIn * MIX_SAMPLE_RATE);
  const fadeOut = Math.round(settings.fadeOut * MIX_SAMPLE_RATE);
  let clipped = false;
  const outputPlanes = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const addedPlanes = outputPlanes.map((_, c) => added.getChannelData(Math.min(c, added.numberOfChannels - 1)));
  const originalPlanes = original
    ? outputPlanes.map((_, c) => original.getChannelData(Math.min(c, original.numberOfChannels - 1)))
    : null;
  for (let block = 0; block < frames; block += MIX_SAMPLE_RATE) {
    signal.throwIfAborted();
    const end = Math.min(frames, block + MIX_SAMPLE_RATE);
    for (let c = 0; c < 2; c++) {
      const out = outputPlanes[c];
      const bed = originalPlanes?.[c];
      const overlay = addedPlanes[c];
      for (let i = block; i < end; i++) {
        let value = bed && i < bed.length ? bed[i] * settings.originalVolume : 0;
        const t = i - offset;
        if (t >= 0 && t < length && start + t < overlay.length) {
          const gain = Math.min(1, fadeIn ? t / fadeIn : 1, fadeOut ? (length - 1 - t) / fadeOut : 1);
          value += overlay[start + t] * settings.addedVolume * Math.max(0, gain);
        }
        if (Math.abs(value) > 1) clipped = true;
        out[i] = Math.max(-1, Math.min(1, value));
      }
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  signal.throwIfAborted();
  return { buffer, clipped };
}

export function sourceTimeToMixTime(
  time: number,
  timeline: Pick<VideoAudioTimeline, "ranges" | "speed">,
): number | null {
  if (!timeline.ranges) return time / timeline.speed;
  let offset = 0;
  for (const range of timeline.ranges) {
    if (time >= range.start && time < range.end) return (offset + time - range.start) / timeline.speed;
    offset += range.end - range.start;
  }
  return null;
}

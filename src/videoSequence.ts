import { logger } from "./logger";
import {
  ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSource, Input, Output, VideoSampleSink,
  canEncodeAudio, canEncodeVideo, type VideoCodec, type VideoSample,
} from "mediabunny";
import { decodeMixAudio, MIX_SAMPLE_RATE } from "./audioMix";
import { QUALITY_MAP, videoOutputSpec, type VideoContainer } from "./shared";
import { drawPlaced, placePicture, type CropArea } from "./timelineCrop";
import type { SoundMixer } from "./timelineSound";

/** One stretch of a video. Several can share a `file` and `input` (sections of the same clip). */
export interface SequenceClip {
  file: File;
  input: Input;
  firstTimestamp: number;
  duration: number;
  start: number;
  end: number;
  width: number;
  height: number;
  hasAudio: boolean;
  /** Sound to use instead of the file's own, with the same times, e.g. after voice cleanup. */
  audio?: Input;
  /** The part of the picture to show. Missing: all of it. */
  crop?: CropArea;
  thumbnail: string;
}

export interface SequenceSettings {
  container: VideoContainer;
  codec: VideoCodec;
  width: number;
  height: number;
  frameRate: number;
  quality: number;
  keepAudio: boolean;
}

function thumbnailOf(sample: VideoSample): string {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 160 / sample.displayWidth);
  canvas.width = Math.max(1, Math.round(sample.displayWidth * scale));
  canvas.height = Math.max(1, Math.round(sample.displayHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("A canvas is required to preview clips.");
  sample.draw(ctx, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7);
}

export async function inspectSequenceClip(file: File, signal: AbortSignal): Promise<SequenceClip> {
  signal.throwIfAborted();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) throw new Error("This browser cannot decode this video's frames.");
    const firstTimestamp = Math.max(0, await track.getFirstTimestamp());
    const duration = await track.computeDuration();
    signal.throwIfAborted();
    if (!Number.isFinite(duration) || duration <= firstTimestamp) throw new Error("The video has no playable duration.");
    const sample = await new VideoSampleSink(track).getSample(firstTimestamp);
    if (!sample) throw new Error("The video's first frame could not be decoded.");
    let width: number;
    let height: number;
    let thumbnail: string;
    try {
      signal.throwIfAborted();
      width = sample.displayWidth;
      height = sample.displayHeight;
      thumbnail = thumbnailOf(sample);
    } finally {
      sample.close();
    }
    const hasAudio = !!await input.getPrimaryAudioTrack();
    signal.throwIfAborted();
    return { file, input, firstTimestamp, duration, start: firstTimestamp, end: duration, width, height, hasAudio, thumbnail };
  } catch (error) {
    input.dispose();
    throw new Error(`${file.name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

export function sequenceDuration(clips: SequenceClip[]) {
  if (!clips.length) throw new Error("Add at least one video clip.");
  let total = 0;
  for (const clip of clips) {
    if (![clip.start, clip.end].every(Number.isFinite)
      || clip.start < clip.firstTimestamp || clip.end > clip.duration || clip.end - clip.start < 0.001) {
      throw new Error(`${clip.file.name}: keep at least 0.001 seconds, within the video's start and end.`);
    }
    total += clip.end - clip.start;
  }
  return total;
}

/** Pad silent/missing tails and round cumulative boundaries, not each clip independently. */
export async function prepareSequenceAudio(clip: SequenceClip, offset: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const duration = clip.end - clip.start;
  const length = Math.round((offset + duration) * MIX_SAMPLE_RATE) - Math.round(offset * MIX_SAMPLE_RATE);
  const input = clip.audio ?? clip.input;
  const decoded = clip.hasAudio ? await decodeMixAudio(input, signal, {
    input, ranges: [{ start: clip.start, end: clip.end }], duration, speed: 1, speedAudio: "stretch",
  }) : null;
  signal.throwIfAborted();
  if (decoded?.length === length) return decoded;
  const buffer = new AudioBuffer({ numberOfChannels: 2, sampleRate: MIX_SAMPLE_RATE, length });
  if (decoded) {
    for (let channel = 0; channel < 2; channel++) {
      buffer.getChannelData(channel).set(decoded.getChannelData(channel).subarray(0, length));
    }
  }
  return buffer;
}

export async function exportVideoSequence(
  clips: SequenceClip[],
  settings: SequenceSettings,
  signal: AbortSignal,
  onProgress: (fraction: number, message: string) => void,
  /** Draws on each finished frame, e.g. captions. `time` is on the joined video. */
  overlay: ((ctx: CanvasRenderingContext2D, time: number, width: number, height: number) => void) | null = null,
  /** Mixes added audio into each stretch of the clips' sound (src/timelineSound.ts). */
  mixer: SoundMixer | null = null,
): Promise<File> {
  signal.throwIfAborted();
  const duration = sequenceDuration(clips);
  const { width, height, frameRate, quality } = settings;
  if (!["mp4", "webm"].includes(settings.container)
    || ![width, height].every(value => Number.isInteger(value) && value >= 2 && value <= 8192 && value % 2 === 0)
    || ![24, 30, 60].includes(frameRate) || !QUALITY_MAP[quality]) {
    throw new Error("Choose even output dimensions from 2 to 8192 pixels, a supported frame rate, and a quality preset.");
  }
  const spec = videoOutputSpec(settings.container);
  if (!spec.format.getSupportedVideoCodecs().includes(settings.codec)
    || !await canEncodeVideo(settings.codec, { width, height, frameRate, quality: QUALITY_MAP[quality] })) {
    throw new Error("This browser cannot encode the selected video format. Try another codec or smaller output.");
  }
  const hasAudio = !!mixer || (settings.keepAudio && clips.some(clip => clip.hasAudio));
  const audioCodec = settings.container === "mp4" ? "aac" : "opus";
  if (hasAudio && !await canEncodeAudio(audioCodec, { sampleRate: MIX_SAMPLE_RATE, numberOfChannels: 2 })) {
    throw new Error("This browser cannot encode the audio. Choose another format or export without sound.");
  }
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("A canvas is required to join clips.");
  const target = new BufferTarget();
  const output = new Output({ format: spec.format, target });
  const video = new CanvasSource(canvas, { codec: settings.codec, quality: QUALITY_MAP[quality] });
  const audio = hasAudio ? new AudioBufferSource({ codec: audioCodec, bitrate: 128_000 }) : null;
  // Track-level frameRate snaps timestamps, which moves fractional trim boundaries.
  output.addVideoTrack(video);
  if (audio) output.addAudioTrack(audio);
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  let cancellation: Promise<void> | null = null;
  const cancelOutput = () => {
    if (output.state === "finalized" || output.state === "canceled") return;
    cancellation ??= output.cancel().catch((error: unknown) => logger.error("Joined-video cleanup failed:", error));
  };
  signal.addEventListener("abort", abort, { once: true });
  controller.signal.addEventListener("abort", cancelOutput, { once: true });
  try {
    signal.throwIfAborted();
    await output.start();
    let offset = 0;
    for (const [index, clip] of clips.entries()) {
      controller.signal.throwIfAborted();
      const clipDuration = clip.end - clip.start;
      const count = Math.ceil(clipDuration * frameRate - 1e-8);
      const track = await clip.input.getPrimaryVideoTrack();
      if (!track) throw new Error(`${clip.file.name}: the video track is no longer available.`);
      const timestamps = function* () {
        for (let frame = 0; frame < count; frame++) yield clip.start + frame / frameRate;
      };
      const writeVideo = async () => {
        let frame = 0;
        for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(timestamps())) {
          try {
            controller.signal.throwIfAborted();
            if (!sample) throw new Error("A frame in this trim range could not be decoded.");
            const placed = placePicture({ width: sample.displayWidth, height: sample.displayHeight }, clip.crop, settings);
            drawPlaced(ctx, settings, placed, (x, y, w, h) => sample.draw(ctx, x, y, w, h));
            const time = frame / frameRate;
            overlay?.(ctx, offset + time, width, height);
            const frameDuration = Math.min(1 / frameRate, clipDuration - time);
            await video.add(offset + time, frameDuration, { keyFrame: frame === 0 });
            frame++;
            onProgress(Math.min(0.95, (offset + time + frameDuration) / duration * 0.95),
              `Joining clip ${index + 1}/${clips.length}: ${clip.file.name}`);
          } finally {
            sample?.close();
          }
        }
        if (frame !== count) throw new Error("The video ended before its trim range was decoded.");
      };
      const writeAudio = async () => {
        if (audio) {
          const own = settings.keepAudio ? clip : { ...clip, hasAudio: false };
          const buffer = await prepareSequenceAudio(own, offset, controller.signal);
          controller.signal.throwIfAborted();
          await mixer?.mix(buffer, offset, controller.signal);
          await audio.add(buffer);
        }
      };
      const tasks = [writeVideo(), writeAudio()];
      try {
        await Promise.all(tasks);
      } catch (error) {
        controller.abort();
        await Promise.allSettled(tasks);
        if (signal.aborted) signal.throwIfAborted();
        throw new Error(`${clip.file.name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
      offset += clipDuration;
    }
    controller.signal.throwIfAborted();
    video.close();
    audio?.close();
    onProgress(0.97, "Finalizing joined video...");
    await output.finalize();
    signal.throwIfAborted();
    if (!target.buffer) throw new Error("Joining produced no video data.");
    const name = `${clips[0].file.name.replace(/\.[^.]+$/, "")}_joined.${spec.ext}`;
    onProgress(1, "Joined video ready.");
    signal.throwIfAborted();
    return new File([target.buffer], name, { type: spec.mime });
  } finally {
    signal.removeEventListener("abort", abort);
    controller.signal.removeEventListener("abort", cancelOutput);
    if (cancellation) await cancellation;
    if (output.state !== "finalized" && output.state !== "canceled") await output.cancel();
  }
}

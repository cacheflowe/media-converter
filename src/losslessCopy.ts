// Exports cuts by copying the encoded video and sound as they are: fast, and
// nothing is lost. A copied stretch can only begin on a key frame (a frame
// stored whole), so each one starts at the last key frame before its cut.
import {
  BufferTarget, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, MkvOutputFormat, MovOutputFormat, Mp4OutputFormat,
  Output, WebMOutputFormat, type AudioCodec, type EncodedPacket, type OutputFormat, type VideoCodec,
} from "mediabunny";
import type { SequenceClip } from "./videoSequence";

export type Cut = { clip: SequenceClip; start: number; end: number };

/** A stretch that is copied in one go. `extra` says which cuts keep more than asked for, and how many seconds. */
export type CopyPart = Cut & { extra: { index: number; seconds: number }[] };

/** Times this close are the same: containers round them to milliseconds. */
const SAME = 0.002;
/** Frames are stored out of order; this many past the end in a row means none before it are left. */
const LOOKAHEAD = 16;

const nameOf = (clip: SequenceClip) => `“${clip.file.name}”`;

/** The stretch that can be copied for each cut. */
async function snap(cut: Cut, index: number): Promise<CopyPart> {
  const track = await cut.clip.input.getPrimaryVideoTrack();
  if (!track) throw new Error(`${nameOf(cut.clip)}: the video track is no longer available.`);
  const sink = new EncodedPacketSink(track);
  const key = (await sink.getKeyPacket(cut.start + SAME, { verifyKeyPackets: true })) ?? (await sink.getFirstKeyPacket({ verifyKeyPackets: true }));
  if (!key || key.timestamp >= cut.end) throw new Error(`${nameOf(cut.clip)} has no key frame to start from here, so it can't be copied.`);
  const seconds = cut.start - key.timestamp;
  return { ...cut, start: key.timestamp, extra: seconds > SAME ? [{ index, seconds }] : [] };
}

/**
 * What a copy of these cuts would hold: a part per cut, or for one joined file
 * as few as possible. There, a cut that continues where the previous one ended
 * isn't a cut at all, and neither is one with no key frame inside the gap:
 * going back to the key frame would repeat what was just shown.
 */
export async function planCopy(cuts: Cut[], joined: boolean): Promise<CopyPart[]> {
  const parts: CopyPart[] = [];
  for (const [index, cut] of cuts.entries()) {
    const part = await snap(cut, index);
    const last = parts.at(-1);
    const gap = last ? cut.start - last.end : 0;
    if (joined && last && last.clip === cut.clip && gap > -SAME && part.start < last.end + SAME) {
      last.end = Math.max(last.end, cut.end);
      if (gap > SAME) last.extra.push({ index, seconds: gap });
    } else parts.push(part);
  }
  if (joined) await checkJoinable(parts);
  return parts;
}

type Streams = { video: string; audio: string };

const bytes = (data: AllowSharedBufferSource | undefined) =>
  data ? Array.from(ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)).join() : "";

/** Everything a player reads once at the start of a file, so it has to be the same in every part. */
async function streamsOf(clip: SequenceClip): Promise<Streams> {
  const [video, audio] = [await clip.input.getPrimaryVideoTrack(), await clip.input.getPrimaryAudioTrack()];
  const [picture, sound] = [await video?.getDecoderConfig(), await audio?.getDecoderConfig()];
  return {
    video: JSON.stringify([picture?.codec, picture?.codedWidth, picture?.codedHeight, await video?.getTransformationMatrix(), bytes(picture?.description)]),
    audio: JSON.stringify([sound?.codec, sound?.sampleRate, sound?.numberOfChannels, bytes(sound?.description)]),
  };
}

async function checkJoinable(parts: CopyPart[]) {
  const clips = [...new Set(parts.map((part) => part.clip))];
  if (clips.length < 2) return;
  const first = await streamsOf(clips[0]);
  for (const clip of clips.slice(1)) {
    const other = await streamsOf(clip);
    const differs = other.video !== first.video ? "video" : other.audio !== first.audio ? "sound" : "";
    if (differs) {
      throw new Error(`The ${differs} of ${nameOf(clip)} was recorded in another format than ${nameOf(clips[0])}, so they can't be joined without re-encoding. Export each clip as its own file, or turn copying off.`);
    }
  }
}

/** The kind of file these streams came in, or the closest one that can hold them. */
async function formatFor(clip: SequenceClip, video: VideoCodec, audio: AudioCodec | null): Promise<OutputFormat> {
  const matroska = /webm|matroska/i.test(await clip.input.getMimeType());
  const formats = matroska
    ? [new WebMOutputFormat(), new MkvOutputFormat()]
    : [new Mp4OutputFormat(), new MovOutputFormat(), new MkvOutputFormat()];
  const format = formats.find((other) => other.getSupportedVideoCodecs().includes(video) && (!audio || other.getSupportedAudioCodecs().includes(audio)));
  if (!format) throw new Error(`${nameOf(clip)}: its format can't be copied. Turn copying off to convert it.`);
  return format;
}

/** Copies the parts (see planCopy()) into one file, back to back. */
export async function copyParts(
  parts: CopyPart[],
  options: { keepAudio: boolean; name: string },
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
): Promise<File> {
  signal.throwIfAborted();
  const { clip } = parts[0];
  const total = parts.reduce((sum, part) => sum + part.end - part.start, 0);
  const videoTrack = await clip.input.getPrimaryVideoTrack();
  const audioTrack = options.keepAudio ? await clip.input.getPrimaryAudioTrack() : null;
  const videoCodec = await videoTrack?.getCodec();
  const audioCodec = (await audioTrack?.getCodec()) ?? null;
  if (!videoTrack || !videoCodec || (audioTrack && !audioCodec)) throw new Error(`${nameOf(clip)}: its format can't be copied. Turn copying off to convert it.`);
  const format = await formatFor(clip, videoCodec, audioCodec);
  const target = new BufferTarget();
  const output = new Output({ format, target });
  const video = new EncodedVideoPacketSource(videoCodec);
  const audio = audioCodec ? new EncodedAudioPacketSource(audioCodec) : null;
  output.addVideoTrack(video, {
    transformationMatrix: await videoTrack.getTransformationMatrix(),
    canBeTransparent: await videoTrack.canBeTransparent(),
  });
  if (audio) output.addAudioTrack(audio);
  const videoMeta = { decoderConfig: (await videoTrack.getDecoderConfig()) ?? undefined };
  const audioMeta = { decoderConfig: (await audioTrack?.getDecoderConfig()) ?? undefined };

  /** Copies the pictures of one part to `at` seconds. Returns where they end. */
  async function copyVideo(part: CopyPart, at: number): Promise<number> {
    const track = (await part.clip.input.getPrimaryVideoTrack())!;
    const sink = new EncodedPacketSink(track);
    const first = await sink.getKeyPacket(part.start + SAME, { verifyKeyPackets: true });
    if (!first) throw new Error(`${nameOf(part.clip)}: the video could not be read.`);
    let end = at;
    let newest = -Infinity;
    let length = 1 / 30;
    /** Past the end so far. Written after all when a frame before the end follows, which may be built on them. */
    let past: EncodedPacket[] = [];
    const write = async (packet: EncodedPacket) => {
      const timestamp = Math.max(0, packet.timestamp - part.start + at);
      length = packet.duration || length;
      // Muxers refuse a key frame that is shown before earlier frames
      const type = packet.type === "key" && timestamp < newest ? "delta" : packet.type;
      newest = Math.max(newest, timestamp);
      end = Math.max(end, timestamp + length);
      await video.add(packet.clone({ timestamp, duration: length, type }), videoMeta);
    };
    for await (const packet of sink.packets(first, undefined, { verifyKeyPackets: true })) {
      signal.throwIfAborted();
      // Shown before the key frame, and built on frames that aren't copied
      if (packet.timestamp < first.timestamp) continue;
      // Frames between written ones are kept, so none is missing just before the end
      if (packet.timestamp > part.end - SAME && packet.timestamp - part.start + at > newest) {
        past.push(packet);
        if (past.length >= LOOKAHEAD) break;
        continue;
      }
      for (const held of past) await write(held);
      past = [];
      await write(packet);
      onProgress(Math.min(1, end / total));
    }
    return end;
  }

  /** Copies the sound that goes with the pictures from `at` to `until`, to the nearest packet (about 0.01 s). */
  async function copyAudio(part: CopyPart, at: number, until: number, from: number): Promise<number> {
    const track = await part.clip.input.getPrimaryAudioTrack();
    if (!audio || !track) return from;
    const sink = new EncodedPacketSink(track);
    const first = (await sink.getPacket(part.start)) ?? (await sink.getFirstPacket());
    if (!first) return from;
    let end = from;
    for await (const packet of sink.packets(first)) {
      signal.throwIfAborted();
      const time = packet.timestamp - part.start + at;
      const middle = time + packet.duration / 2;
      if (middle < at) continue;
      if (middle >= until) break;
      const timestamp = Math.max(end, time);
      end = timestamp + packet.duration;
      await audio.add(packet.clone({ timestamp }), audioMeta);
    }
    return end;
  }

  try {
    await output.start();
    let at = 0;
    let heard = 0;
    for (const part of parts) {
      const until = await copyVideo(part, at);
      heard = await copyAudio(part, at, until, heard);
      at = until;
    }
    video.close();
    audio?.close();
    await output.finalize();
    signal.throwIfAborted();
    if (!target.buffer) throw new Error("Copying produced no video data.");
    return new File([target.buffer], `${options.name}${format.fileExtension}`, { type: format.mimeType });
  } finally {
    if (output.state !== "finalized" && output.state !== "canceled") await output.cancel();
  }
}

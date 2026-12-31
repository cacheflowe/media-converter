// Added audio on the timeline (music, a voiceover), as plain functions: where each
// sound plays, its edits, and the mix used by the export. Sounds sit at a time on
// the timeline and stay there when the clips above change.
import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from "mediabunny";
import { decodeMixAudio, MIX_SAMPLE_RATE } from "./audioMix";

/** An opened audio file. */
export type SoundMedia = { file: File; input: Input; duration: number };

/** One use of an audio file. Never changed in place, so every step can be kept for undo. */
export type TimelineSound = {
  id: number;
  media: SoundMedia;
  /** Where it starts on the timeline, in seconds. */
  at: number;
  /** The part of the file that plays. */
  start: number;
  end: number;
  /** 0 to 1. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
};

/** Shortest sound, in seconds. */
export const MIN_SOUND = 0.2;

let nextId = 1;
export const newSound = (media: SoundMedia, fields: Partial<Omit<TimelineSound, "id" | "media">> = {}): TimelineSound => {
  const end = Math.min(media.duration, fields.end ?? media.duration);
  return {
    id: nextId++, media, at: fields.at ?? 0, start: Math.max(0, Math.min(fields.start ?? 0, end)), end,
    volume: Math.min(1, fields.volume ?? 1), fadeIn: fields.fadeIn ?? 0, fadeOut: fields.fadeOut ?? 0,
  };
};

export async function openSound(file: File, signal: AbortSignal): Promise<SoundMedia> {
  signal.throwIfAborted();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) throw new Error("This file has no audio this browser can decode.");
    const duration = await track.computeDuration();
    signal.throwIfAborted();
    if (!Number.isFinite(duration) || duration < MIN_SOUND) throw new Error(`The audio is shorter than ${MIN_SOUND} seconds.`);
    return { file, input, duration };
  } catch (error) {
    input.dispose();
    throw new Error(`${file.name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** What is heard of a sound in a video of `duration` seconds: it ends with the video. Null when it starts later. */
export function audiblePart(sound: TimelineSound, duration: number) {
  const length = Math.min(sound.end - sound.start, duration - sound.at);
  if (length <= 0.001) return null;
  // Fades that don't fit share the length in proportion
  const fit = Math.min(1, length / Math.max(sound.fadeIn + sound.fadeOut, 1e-9));
  return { length, fadeIn: sound.fadeIn * fit, fadeOut: sound.fadeOut * fit };
}

/** The fade level `t` seconds into a part. */
export const fadeLevel = (t: number, { length, fadeIn, fadeOut }: { length: number; fadeIn: number; fadeOut: number }) =>
  Math.max(0, Math.min(1, fadeIn ? t / fadeIn : 1, fadeOut ? (length - t) / fadeOut : 1));

/** Moves one edge to `time` on the timeline; what plays at any moment stays the same. */
export function trimSound(sound: TimelineSound, edge: "start" | "end", time: number): TimelineSound {
  const inFile = sound.start + time - sound.at;
  if (edge === "end") return { ...sound, end: Math.min(sound.media.duration, Math.max(inFile, sound.start + MIN_SOUND)) };
  const start = Math.max(0, sound.start - sound.at, Math.min(inFile, sound.end - MIN_SOUND));
  return { ...sound, start, at: Math.max(0, sound.at + start - sound.start) };
}

/** Starts a sound at `time`, inside a video of `duration` seconds. */
export const placeSound = (sound: TimelineSound, time: number, duration: number): TimelineSound =>
  ({ ...sound, at: Math.max(0, Math.min(time, duration - MIN_SOUND)) });

/** A row for each sound, so those that play at the same time are shown under each other. */
export function soundRows(sounds: TimelineSound[]): number[] {
  const rows: number[] = [];
  sounds.forEach((sound, index) => {
    let row = 0;
    const taken = (other: TimelineSound, i: number) => rows[i] === row
      && other.at < sound.at + sound.end - sound.start && sound.at < other.at + other.end - other.start;
    while (sounds.slice(0, index).some(taken)) row++;
    rows.push(row);
  });
  return rows;
}

/** The outline of a sound as an SVG path in a 0..`width` by -1..1 box. Null when it can't be read. */
export async function soundWave(media: SoundMedia, signal: AbortSignal): Promise<{ path: string; width: number } | null> {
  const track = await media.input.getPrimaryAudioTrack();
  if (!track) return null;
  const width = Math.round(Math.min(3000, Math.max(50, media.duration * 20)));
  const peaks = new Float32Array(width);
  let top = 0.05;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
    if (signal.aborted) return null;
    const data = buffer.getChannelData(0);
    const perFrame = width / media.duration / buffer.sampleRate;
    const first = (timestamp / media.duration) * width;
    // Every fourth sample is plenty for a picture
    for (let i = 0; i < data.length; i += 4) {
      const x = Math.floor(first + i * perFrame);
      const level = Math.abs(data[i]);
      if (x >= 0 && x < width && level > peaks[x]) peaks[x] = level;
      if (level > top) top = level;
    }
  }
  const points = Array.from(peaks, (peak, x) => [x + 0.5, Math.max(0.03, (peak / top) * 0.9)]);
  const line = (list: number[][], sign: number) => list.map(([x, y]) => `${x} ${(y * sign).toFixed(2)}`).join("L");
  return { path: `M${line(points, -1)}L${line(points.reverse(), 1)}Z`, width };
}

/**
 * Mixes added sounds into the clips' sound for the export, one stretch at a time.
 * Each sound is decoded once, when it is first heard, and let go after its end.
 */
export function createSoundMixer(sounds: TimelineSound[], clipVolume: number, duration: number) {
  const waiting = sounds.flatMap((sound) => {
    const part = audiblePart(sound, duration);
    return part && sound.volume > 0 ? [{ sound, part, buffer: null as Promise<AudioBuffer> | null }] : [];
  });
  let loud = false;
  return {
    /** The mix went past full scale somewhere and was cut off there. */
    wasLoud: () => loud,
    /** Adds what plays from `offset` seconds on to `target` (stereo, at the mix rate). */
    async mix(target: AudioBuffer, offset: number, signal: AbortSignal) {
      const planes = [target.getChannelData(0), target.getChannelData(1)];
      if (clipVolume !== 1) {
        for (const plane of planes) for (let i = 0; i < plane.length; i++) plane[i] *= clipVolume;
      }
      const from = Math.round(offset * MIX_SAMPLE_RATE);
      let mixed = false;
      for (const entry of [...waiting]) {
        const { sound, part } = entry;
        const at = Math.round(sound.at * MIX_SAMPLE_RATE);
        const length = Math.round(part.length * MIX_SAMPLE_RATE);
        const first = Math.max(0, at - from);
        const last = Math.min(target.length, at + length - from);
        if (last > first) {
          const range = { start: sound.start, end: sound.start + part.length };
          entry.buffer ??= decodeMixAudio(sound.media.input, signal, {
            input: sound.media.input, ranges: [range], duration: part.length, speed: 1, speedAudio: "stretch",
          });
          let buffer: AudioBuffer;
          try {
            buffer = await entry.buffer;
          } catch (error) {
            signal.throwIfAborted();
            throw new Error(`Added audio “${sound.media.file.name}”: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
          }
          signal.throwIfAborted();
          mixed = true;
          planes.forEach((plane, channel) => {
            const data = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
            for (let i = first; i < last; i++) {
              const t = i + from - at;
              if (t >= data.length) break;
              plane[i] += data[t] * sound.volume * fadeLevel(t / MIX_SAMPLE_RATE, part);
            }
          });
        }
        if (at + length <= from + target.length) waiting.splice(waiting.indexOf(entry), 1);
      }
      if (!mixed) return;
      for (const plane of planes) {
        for (let i = 0; i < plane.length; i++) {
          if (Math.abs(plane[i]) <= 1) continue;
          loud = true;
          plane[i] = Math.sign(plane[i]);
        }
      }
    },
  };
}

export type SoundMixer = ReturnType<typeof createSoundMixer>;

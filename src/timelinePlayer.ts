// Plays several cuts of several videos back to back on one canvas, without
// rendering a joined file first. Used by the timeline workspace and prototypes/timeline.html.
//
// - Frames are decoded with Mediabunny and drawn on a canvas. Each cut has its
//   own reader (decoder), opened `preload` seconds early so it is ready at the cut.
// - Sound is decoded ahead and scheduled on an AudioContext, whose clock also
//   decides which frame is due, so picture and sound can't drift apart.
// - Every cut is measured: how late its first frame was, and the freeze around it.
import { AudioBufferSink, CanvasSink, type Input, type WrappedCanvas } from "mediabunny";
import { logger } from "./logger";
import { audiblePart, fadeLevel, type TimelineSound } from "./timelineSound";
import { drawPlaced, placePicture, type CropArea } from "./timelineCrop";
import type { SequenceClip } from "./videoSequence";

export type TimelineSegment = { clip: SequenceClip; start: number; end: number; crop?: CropArea };

/** A cut the playhead crossed. Times in milliseconds. */
export type CutReport = {
  index: number;
  /** How long after the cut its first frame was drawn. */
  late: number;
  /** Time between the last frame before the cut and the first one after it. */
  gap: number;
  /** The next cut's decoder had a frame ready when the cut came. */
  ready: boolean;
  /** No frame arrived before the following cut, so this one was never seen. */
  missed: boolean;
};

export type PlaybackReport = {
  cuts: CutReport[];
  shown: number;
  /** Frames that came too late, or too close together for the screen, to be drawn. */
  skipped: number;
  /** Frames drawn over 50 ms after their time: the decoder can't keep up. */
  behind: number;
  /** Longest time between two screen refreshes, in ms. Large: the page itself was held up, not the decoder. */
  stall: number;
  /** Screen refreshes that came over 100 ms after the previous one. */
  stalls: number;
  /** Time from pressing play to the first frame, in ms. */
  startup: number;
};

const FRAME_QUEUE = 6;
const MAX_READERS = 3;
const AUDIO_AHEAD = 1;
const AUDIO_FADE = 0.005;
const EPSILON = 1e-4;
/** Longest side of decoded frames. A crop shows only part of one, so stills get more. */
const FRAME_SIDE = 1280;
const STILL_SIDE = 1920;

type Reader = {
  index: number;
  queue: WrappedCanvas[];
  done: boolean;
  wake: () => void;
  firstFrame: Promise<void>;
  close: () => void;
};

export type TimelinePlayerOptions = {
  canvas: HTMLCanvasElement;
  onTime: (time: number) => void;
  onState: (playing: boolean) => void;
  onReport: (report: PlaybackReport) => void;
  onError: (error: unknown) => void;
};

export function createTimelinePlayer(options: TimelinePlayerOptions) {
  const context2d = options.canvas.getContext("2d", { alpha: false });
  if (!context2d) throw new Error("A canvas is required to play the timeline.");
  const ctx = context2d;

  let segments: TimelineSegment[] = [];
  let offsets: number[] = [];
  let duration = 0;
  let time = 0;
  let preload = 2;
  let audio: AudioContext | null = null;
  let session: { stop: () => void } | null = null;
  const stillSinks = new Map<SequenceClip, { size: string; sink: Promise<CanvasSink> }>();
  let wantedStill: { clip: SequenceClip; time: number; crop?: CropArea } | null = null;
  /** Show whole pictures, whatever their crop. */
  let whole = false;
  let clipVolume = 1;
  let sounds: TimelineSound[] = [];
  /** Volume controls of what is playing: by sound id, or "clips" for the clips' own sound. */
  const levels = new Map<number | "clips", Set<GainNode>>();
  let stillBusy: Promise<void> | null = null;

  function setSegments(next: TimelineSegment[]) {
    pause();
    segments = [...next];
    offsets = [];
    duration = 0;
    for (const segment of segments) {
      offsets.push(duration);
      duration += segment.end - segment.start;
    }
    time = Math.min(time, duration);
  }

  /** The segment playing at `t`; the later one exactly on a cut. */
  function indexAt(t: number) {
    let index = 0;
    while (index < segments.length - 1 && t >= offsets[index + 1] - EPSILON) index++;
    return index;
  }

  const place = (clip: SequenceClip, crop: CropArea | undefined) => placePicture(clip, whole ? undefined : crop, options.canvas);

  /** The size to decode whole frames at: as large as they are shown, up to `side` and their own size. */
  function frameSize(clip: SequenceClip, crop: CropArea | undefined, side: number) {
    const { width, height } = place(clip, crop);
    const scale = Math.min(1, clip.width / width, side / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
  }

  async function makeSink(clip: SequenceClip, size: { width: number; height: number }, poolSize: number) {
    const track = await clip.input.getPrimaryVideoTrack();
    if (!track) throw new Error(`${clip.file.name}: the video track is no longer available.`);
    return new CanvasSink(track, { ...size, fit: "fill", poolSize });
  }

  const draw = (frame: WrappedCanvas, { clip, crop }: { clip: SequenceClip; crop?: CropArea }) =>
    drawPlaced(ctx, options.canvas, place(clip, crop), (x, y, width, height) => ctx.drawImage(frame.canvas, x, y, width, height));

  // --- Paused: show the frame under the playhead, always finishing on the newest request ---

  function seek(t: number) {
    pause();
    time = Math.min(Math.max(0, t), duration);
    options.onTime(time);
    if (!segments.length) return Promise.resolve();
    const index = indexAt(time);
    const { clip, start, end, crop } = segments[index];
    return showFrame(clip, Math.min(start + time - offsets[index], end - EPSILON), { crop });
  }

  /** Shows any frame of a clip without moving the playhead, e.g. the edge being trimmed. */
  function showFrame(clip: SequenceClip, at: number, as?: { crop?: CropArea }): Promise<void> {
    pause();
    // By default cropped like the part of the clip that plays then
    const same = segments.filter((segment) => segment.clip === clip);
    const { crop } = as ?? same.find(({ start, end }) => at >= start - EPSILON && at <= end + EPSILON) ?? same[0] ?? {};
    wantedStill = { clip, time: at, crop };
    stillBusy ??= drawStills().finally(() => { stillBusy = null; });
    return stillBusy;
  }

  async function drawStills() {
    while (wantedStill) {
      const { clip, time: at, crop } = wantedStill;
      wantedStill = null;
      try {
        const size = frameSize(clip, crop, STILL_SIDE);
        const key = `${size.width}x${size.height}`;
        let made = stillSinks.get(clip);
        if (made?.size !== key) stillSinks.set(clip, (made = { size: key, sink: makeSink(clip, size, 2) }));
        const frame = await (await made.sink).getCanvas(Math.max(clip.firstTimestamp, at));
        if (frame && !session && segments.length) draw(frame, { clip, crop });
      } catch (error) {
        stillSinks.delete(clip);
        // The clip may have been closed while its frame was being read
        if (segments.some((segment) => segment.clip === clip)) options.onError(error);
      }
    }
  }

  // --- Playing ---

  function openReader(index: number, from: number, onError: (error: unknown) => void): Reader {
    const { clip, end, crop } = segments[index];
    let closed = false;
    let resume: (() => void) | null = null;
    let gotFirst!: () => void;
    const reader: Reader = {
      index,
      queue: [],
      done: false,
      wake: () => { resume?.(); resume = null; },
      firstFrame: new Promise((resolve) => { gotFirst = resolve; }),
      close: () => { closed = true; reader.wake(); },
    };
    void (async () => {
      // The pool also covers the frame being drawn and the one being decoded
      const sink = await makeSink(clip, frameSize(clip, crop, FRAME_SIDE), FRAME_QUEUE + 3);
      if (closed) return;
      // Leaving the loop closes the decoder
      for await (const frame of sink.canvases(from, end)) {
        if (closed) break;
        reader.queue.push(frame);
        gotFirst();
        while (reader.queue.length >= FRAME_QUEUE && !closed) {
          await new Promise<void>((resolve) => { resume = resolve; });
        }
        if (closed) break;
      }
    })().catch((error) => { if (!closed) onError(error); }).finally(() => {
      reader.done = true;
      gotFirst();
    });
    return reader;
  }

  async function play() {
    if (session || !segments.length) return;
    if (time >= duration - 0.02) time = 0;
    const pressed = performance.now();
    // Must happen inside the tap, or phones keep the sound locked
    audio ??= new AudioContext({ latencyHint: "interactive" });
    const context = audio;
    const resumed = context.resume();

    const from = time;
    const first = indexAt(from);
    const readers = new Map<number, Reader>();
    const nodes = new Set<AudioBufferSourceNode>();
    const report: PlaybackReport = { cuts: [], shown: 0, skipped: 0, behind: 0, stall: 0, stalls: 0, startup: 0 };
    let stopped = false;
    let raf = 0;
    let clockStart = 0;
    let current = first;
    let lastDrawn = 0;
    let lastTick = 0;
    let awaitingCut: { ready: boolean; due: number } | null = null;

    const self = {
      stop() {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(raf);
        for (const reader of readers.values()) reader.close();
        for (const node of nodes) node.stop();
        levels.clear();
        if (session === self) session = null;
        options.onState(false);
        options.onReport(report);
      },
    };
    const fail = (error: unknown) => {
      if (stopped) return;
      self.stop();
      options.onError(error);
    };
    session = self;
    options.onState(true);

    const sourceStart = (index: number) =>
      segments[index].start + (index === first ? from - offsets[index] : 0);
    const open = (index: number) => {
      let reader = readers.get(index);
      if (!reader) readers.set(index, (reader = openReader(index, sourceStart(index), fail)));
      return reader;
    };

    try {
      await Promise.all([open(first).firstFrame, resumed]);
    } catch (error) {
      fail(error);
      return;
    }
    if (stopped) return;
    clockStart = context.currentTime + 0.06;
    void scheduleClips().catch(fail);
    for (const sound of sounds) {
      const part = audiblePart(sound, duration);
      if (part) void schedule(sound.media.input, sound.id, sound.volume, { at: sound.at, start: sound.start, ...part }).catch(fail);
    }
    raf = requestAnimationFrame(tick);

    async function scheduleClips() {
      for (let index = first; index < segments.length && !stopped; index++) {
        const { clip, start, end } = segments[index];
        if (!clip.hasAudio) continue;
        // A tiny fade on each side stops cuts from clicking
        await schedule(clip.audio ?? clip.input, "clips", clipVolume,
          { at: offsets[index], start, length: end - start, fadeIn: AUDIO_FADE, fadeOut: AUDIO_FADE });
      }
    }

    /** Plays a stretch of `input` from timeline time `at`, decoding just ahead of the clock. */
    async function schedule(
      input: Input, key: number | "clips", volume: number,
      part: { at: number; start: number; length: number; fadeIn: number; fadeOut: number },
    ) {
      const skipped = Math.max(0, from - part.at);
      if (skipped >= part.length) return;
      const start = part.start + skipped;
      const end = part.start + part.length;
      const cutAt = (source: number) => clockStart + part.at - from + source - part.start;
      while (!stopped && cutAt(start) - context.currentTime > Math.max(AUDIO_AHEAD, preload)) await wait(50);
      const track = stopped ? null : await input.getPrimaryAudioTrack();
      if (!track || !(await track.canDecode()) || stopped) return;

      const level = context.createGain();
      const own = levels.get(key) ?? new Set();
      levels.set(key, own.add(level));
      // It may have been turned up or down while waiting
      level.gain.value = key === "clips" ? clipVolume : sounds.find(({ id }) => id === key)?.volume ?? volume;
      level.connect(context.destination);
      const fade = context.createGain();
      fade.connect(level);
      const opened = Math.min(skipped + AUDIO_FADE, part.length);
      fade.gain.setValueAtTime(0, Math.max(0, cutAt(start)));
      fade.gain.linearRampToValueAtTime(fadeLevel(opened, part), cutAt(part.start + opened));
      for (const t of [part.fadeIn, part.length - part.fadeOut, part.length]) {
        if (t > opened) fade.gain.linearRampToValueAtTime(fadeLevel(t, part), cutAt(part.start + t));
      }

      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
        if (stopped) return;
        const begin = Math.max(timestamp, start);
        const finish = Math.min(timestamp + buffer.duration, end);
        // Anything already past is skipped rather than played late
        const late = Math.max(0, context.currentTime - cutAt(begin));
        if (finish - begin - late > 0) {
          const node = context.createBufferSource();
          node.buffer = buffer;
          node.connect(fade);
          node.start(cutAt(begin) + late, begin - timestamp + late, finish - begin - late);
          nodes.add(node);
          node.onended = () => { nodes.delete(node); node.disconnect(); };
        }
        while (!stopped && cutAt(finish) - context.currentTime > AUDIO_AHEAD) await wait(50);
      }
    }

    function tick() {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      if (lastTick) {
        report.stall = Math.max(report.stall, now - lastTick);
        if (now - lastTick > 100) report.stalls++;
      }
      lastTick = now;
      // What is being heard now, which trails the clock by the output delay (large on Bluetooth)
      const t = Math.max(time, from + context.currentTime - clockStart - (context.outputLatency || 0));
      if (t >= duration) {
        time = duration;
        options.onTime(time);
        self.stop();
        return;
      }
      time = t;
      const index = indexAt(t);
      for (const [key, reader] of readers) {
        if (key < index) { reader.close(); readers.delete(key); }
      }
      const reader = open(index);
      for (let next = index + 1; next < segments.length && next < index + MAX_READERS; next++) {
        if (offsets[next] - t > preload) break;
        open(next);
      }
      if (index !== current) {
        if (awaitingCut) {
          report.cuts.push({ index: current, late: now - awaitingCut.due, gap: now - lastDrawn, ready: false, missed: true });
        }
        current = index;
        awaitingCut = { ready: reader.queue.length > 0, due: now - (t - offsets[index]) * 1000 };
      }

      const source = segments[index].start + t - offsets[index];
      let frame: WrappedCanvas | undefined;
      while (reader.queue.length && (reader.queue[0].timestamp <= source + EPSILON || (awaitingCut && !frame))) {
        if (frame) report.skipped++;
        frame = reader.queue.shift();
      }
      if (frame) {
        draw(frame, segments[index]);
        reader.wake();
        report.shown++;
        if (source - frame.timestamp - frame.duration > 0.05) report.behind++;
        if (!report.startup) report.startup = now - pressed;
        if (awaitingCut) {
          report.cuts.push({ index, late: now - awaitingCut.due, gap: now - lastDrawn, ready: awaitingCut.ready, missed: false });
          awaitingCut = null;
        }
        lastDrawn = now;
      }
      options.onTime(t);
    }
  }

  function pause() {
    session?.stop();
  }

  return {
    setSegments,
    seek,
    showFrame,
    play,
    pause,
    getTime: () => time,
    getDuration: () => duration,
    getOffsets: () => [...offsets],
    indexAt,
    isPlaying: () => !!session,
    /** How many seconds before a cut its decoder is opened (0: only once the cut is reached). */
    setPreload(seconds: number) { preload = seconds; },
    /**
     * Sets the volume of the clips' sound and the added sounds. Volumes change while
     * playing; anything else about the sounds stops playback.
     */
    setMix(volume: number, next: TimelineSound[]) {
      const same = next.length === sounds.length && next.every((sound, i) =>
        (["id", "media", "at", "start", "end", "fadeIn", "fadeOut"] as const).every((field) => sound[field] === sounds[i][field]));
      if (!same) pause();
      clipVolume = volume;
      sounds = [...next];
      const now = audio?.currentTime ?? 0;
      // Gliding there quickly avoids crackling
      const glide = (nodes: Set<GainNode> | undefined, to: number) => nodes?.forEach((node) => node.gain.setTargetAtTime(to, now, 0.02));
      glide(levels.get("clips"), volume);
      for (const sound of sounds) glide(levels.get(sound.id), sound.volume);
    },
    /** Shows whole pictures while they are being cropped. Stops playback; seek to see it. */
    setWhole(on: boolean) {
      pause();
      whole = on;
    },
    dispose() {
      pause();
      wantedStill = null;
      segments = [];
      offsets = [];
      sounds = [];
      duration = time = 0;
      stillSinks.clear();
      ctx.fillRect(0, 0, options.canvas.width, options.canvas.height);
      audio?.close().catch((error: unknown) => logger.warn("Could not close the audio output:", error));
      audio = null;
    },
  };
}

export type TimelinePlayer = ReturnType<typeof createTimelinePlayer>;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

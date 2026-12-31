// Voice cleanup on the timeline: runs Enhance Voice (src/voiceEnhance.ts) once over
// each clip's whole sound, in the background, and keeps the result as `clip.audio`.
// Playback and export use it from there, so cuts need no further processing.
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Output, WavOutputFormat } from "mediabunny";
import { createGapFiller, MIX_SAMPLE_RATE } from "./audioMix";
import { logger } from "./logger";
import type { ToolkitRoot } from "./toolkitCore";
import type { SequenceClip } from "./videoSequence";
import { bindEnhanceControls, setupVoiceEnhance, type VoiceEnhanceOptions } from "./voiceEnhance";

/** The input's cleaned-up sound as a WAV with the same times. Rejects with the signal's reason when canceled. */
export async function cleanAudio(
  input: Input, options: VoiceEnhanceOptions, signal: AbortSignal, onStatus: (text: string) => void,
): Promise<Input> {
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) throw new Error("This browser can't decode the clip's audio.");
  const span = { start: 0, end: await track.computeDuration() };
  signal.throwIfAborted();
  let setup: Awaited<ReturnType<typeof setupVoiceEnhance>>;
  try {
    setup = await setupVoiceEnhance({ track, options, span, ranges: [], onStatus, isCancelled: () => signal.aborted });
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  }
  signal.throwIfAborted();
  onStatus("Cleaning up…");
  const target = new BufferTarget();
  const output = new Output({ format: new WavOutputFormat(), target });
  const fillGaps = createGapFiller();
  const conversion = await Conversion.init({
    input, output, tracks: "primary", video: { discard: true }, trim: { start: 0 },
    audio: {
      codec: "pcm-s16", forceTranscode: true, sampleRate: setup.sampleRate ?? MIX_SAMPLE_RATE,
      process: setup.wrap((sample) => fillGaps([sample])),
    },
  });
  if (!conversion.isValid) throw new Error("This browser can't process the clip's audio.");
  const cancel = () => void conversion.cancel().catch((error: unknown) => logger.warn("Voice cleanup didn't stop cleanly:", error));
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    await conversion.execute();
    signal.throwIfAborted();
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
  if (!target.buffer) throw new Error("Voice cleanup produced no sound.");
  return new Input({ formats: ALL_FORMATS, source: new BlobSource(new Blob([target.buffer], { type: "audio/wav" })) });
}

export interface TimelineVoiceDeps {
  root: ToolkitRoot;
  /** The clips on the timeline whose sound is used. */
  getClips(): SequenceClip[];
  /** The settings changed. */
  onChange(): void;
  clean?: typeof cleanAudio;
}

const SETTLE_MS = 400;

export function createTimelineVoice(deps: TimelineVoiceDeps) {
  const { root } = deps;
  const clean = deps.clean ?? cleanAudio;
  const controls = bindEnhanceControls(root, "timeline");
  const status = root.getElementById("timeline-enhance-status") as HTMLElement;
  const progress = root.getElementById("timeline-enhance-progress") as HTMLElement;
  /** Which settings each clip's `audio` was made with. */
  const made = new Map<SequenceClip, string>();
  let failed = new Map<SequenceClip, Error>();
  let key = "";
  let job: { abort: AbortController; done: Promise<void> } | null = null;
  let timer = 0;

  const settings = () => controls.getOptions();
  const pending = () => (settings() ? deps.getClips().filter((clip) => clip.hasAudio && !made.has(clip) && !failed.has(clip)) : []);

  function drop(clip: SequenceClip) {
    clip.audio?.dispose();
    clip.audio = undefined;
    made.delete(clip);
  }

  /** Follows the settings: anything made with others goes. */
  function readSettings() {
    const next = JSON.stringify(settings());
    if (next === key) return;
    key = next;
    job?.abort.abort();
    job = null;
    failed = new Map();
    [...made.keys()].forEach(drop);
  }

  function run() {
    clearTimeout(timer);
    if (job || !pending().length) return;
    const abort = new AbortController();
    const { signal } = abort;
    const options = settings()!;
    const own = (job = { abort, done: Promise.resolve() });
    own.done = (async () => {
      let count = 0;
      for (let clip = pending()[0]; clip && !signal.aborted; clip = pending()[0]) {
        const total = count + pending().length;
        const say = (text: string) => {
          if (!signal.aborted) status.textContent = `${total > 1 ? `Clip ${count + 1} of ${total}: ` : ""}${text}`;
        };
        progress.hidden = false;
        say("Reading the sound…");
        try {
          const audio = await clean(clip.input, options, signal, say);
          if (signal.aborted) audio.dispose();
          else {
            clip.audio = audio;
            made.set(clip, key);
          }
        } catch (error) {
          if (signal.aborted) return;
          logger.error("Voice cleanup failed:", error);
          failed.set(clip, new Error(`Voice cleanup failed for ${clip.file.name}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }));
        }
        count++;
      }
    })().finally(() => {
      if (job !== own) return;
      job = null;
      describe();
    });
  }

  function describe() {
    if (job) return;
    progress.hidden = true;
    const used = deps.getClips().filter((clip) => clip.hasAudio);
    const problem = used.map((clip) => failed.get(clip)).find(Boolean);
    status.classList.toggle("sequence-error", !!problem);
    status.textContent = !settings() ? ""
      : problem ? `${problem.message} It keeps its original sound here. Change a setting to try again.`
      : !used.length ? "These clips have no sound to clean up."
      : pending().length ? "" : "Done. Press Play to hear it.";
  }

  /** Call when the clips changed: cleans up any new ones. */
  function update() {
    readSettings();
    describe();
    run();
  }

  const card = controls.panel!;
  card.addEventListener("change", () => {
    readSettings();
    describe();
    clearTimeout(timer);
    // Several boxes are often ticked in a row
    if (pending().length) {
      status.textContent = "Starting…";
      timer = window.setTimeout(run, SETTLE_MS);
    }
    deps.onChange();
  });

  return {
    update,
    isOn: () => !!settings(),
    save: controls.save,
    restore: controls.restore,
    /** Resolves once every clip is done, for the export. Rejects when one failed or `signal` aborts. */
    async finish(signal: AbortSignal, onStatus: (text: string) => void) {
      const aborted = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      aborted.catch(() => {});
      while (pending().length || job) {
        run();
        onStatus("Cleaning up the voices first…");
        await Promise.race([job?.done, aborted]);
        signal.throwIfAborted();
      }
      for (const clip of settings() ? deps.getClips() : []) if (failed.has(clip)) throw failed.get(clip)!;
    },
    setLocked(on: boolean) { card.inert = on; },
    /** The clips are being closed. */
    reset() {
      clearTimeout(timer);
      job?.abort.abort();
      job = null;
      failed = new Map();
      [...made.keys()].forEach(drop);
      describe();
    },
  };
}

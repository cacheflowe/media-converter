// Batch audio processing: shared format/bitrate/sample-rate/channel settings
// applied to many audio files via sequential Mediabunny conversions.
// Queue and ZIP "Download all" come from the generic batch engine.
import { logger } from "./logger";
import {
  Input,
  ALL_FORMATS,
  BlobSource,
  Output,
  BufferTarget,
  Conversion,
  type ConversionAudioOptions,
} from "mediabunny";
import { AUDIO_FORMATS, markSupportedAudioFormats } from "./audioFormats";
import { createBatchEngine } from "./batchShared";
import { formatBytes, formatDuration } from "./shared";
import { estimateAudioBytes } from "./sizeEstimate";
import { uiIcon } from "./uiKit";
import { bindBatchPrivacy, privacyTags } from "./privacy";
import { bindEnhanceControls, setupVoiceEnhance } from "./voiceEnhance";

type CreateAudioBatchOptions = {
  root: Document | ShadowRoot;
};

export function createAudioBatchWorkflow({ root }: CreateAudioBatchOptions) {
  const g = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id) as T | null;
    if (!el) throw new Error(`Missing audio batch element #${id}.`);
    return el;
  };

  const outFormat = g<HTMLSelectElement>("abatch-out-format");
  const outBitrate = g<HTMLSelectElement>("abatch-out-bitrate");
  const bitrateWrap = g<HTMLDivElement>("abatch-bitrate-wrap");
  const outSampleRate = g<HTMLSelectElement>("abatch-out-samplerate");
  const outChannels = g<HTMLSelectElement>("abatch-out-channels");
  const totalDuration = g<HTMLElement>("abatch-total-duration");
  const sizeEstimate = g<HTMLElement>("abatch-size-estimate");
  bindBatchPrivacy(g<HTMLInputElement>("abatch-privacy-strip"), g<HTMLElement>("abatch-privacy-found"));
  const enhance = bindEnhanceControls(root, "abatch");

  // Durations probed when the batch starts (for the list and the size estimate)
  let durations = new Map<File, number>();
  let probeToken = 0;

  const spec = () => AUDIO_FORMATS[outFormat.value] || AUDIO_FORMATS.mp3;

  function updateEstimate() {
    bitrateWrap.hidden = spec().lossless;
    const known = [...durations.values()];
    const total = known.reduce((sum, d) => sum + d, 0);
    totalDuration.textContent = known.length ? formatDuration(total) : "-";
    if (!known.length) {
      sizeEstimate.textContent = "—";
      return;
    }
    const bytes = known.reduce(
      (sum, duration) =>
        sum +
        estimateAudioBytes({
          duration,
          spec: spec(),
          bitrate: parseInt(outBitrate.value),
          sampleRate: parseInt(outSampleRate.value),
          channels: parseInt(outChannels.value),
        }),
      0,
    );
    sizeEstimate.textContent = `≈ ${formatBytes(bytes)}`;
  }

  [outFormat, outBitrate, outSampleRate, outChannels].forEach((el) => el.addEventListener("change", updateEstimate));
  void markSupportedAudioFormats(outFormat).then(updateEstimate);

  function renderInputItem(file: File) {
    const row = document.createElement("div");
    row.className = "ui-list-row";
    row.title = file.name;
    const icon = document.createElement("span");
    icon.className = "ui-list-meta";
    icon.innerHTML = uiIcon("audio");
    const name = document.createElement("span");
    name.className = "ui-list-name";
    name.textContent = file.name;
    const length = document.createElement("span");
    length.className = "ui-list-meta batch-audio-item-duration";
    length.textContent = "…";
    row.append(icon, name, length);
    const d = durations.get(file);
    if (d !== undefined) length.textContent = formatDuration(d);
    row.dataset.file = String(fileIndex(file));
    return row;
  }

  let currentFiles: File[] = [];
  const fileIndex = (file: File) => currentFiles.indexOf(file);

  /** Reads each file's duration (sequentially: cheap metadata reads) and fills in the list. */
  async function probeDurations(files: File[]) {
    const token = ++probeToken;
    for (const file of files) {
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      let duration: number | null = null;
      try {
        duration = await input.computeDuration();
      } catch (error) {
        logger.warn(`Could not read the length of "${file.name}":`, error);
      } finally {
        input.dispose();
      }
      if (token !== probeToken) return;
      const cell = root
        .getElementById("abatch-thumbs")
        ?.querySelector<HTMLElement>(`[data-file="${fileIndex(file)}"] .batch-audio-item-duration`);
      if (duration !== null && Number.isFinite(duration)) {
        durations.set(file, duration);
        if (cell) cell.textContent = formatDuration(duration);
      } else if (cell) {
        cell.textContent = "?";
      }
      updateEstimate();
    }
  }

  const engine = createBatchEngine({
    elements: {
      thumbs: g("abatch-thumbs"),
      inputCount: g("abatch-input-count"),
      totalSize: g("abatch-total-size"),
      queue: g("abatch-queue"),
      count: g("abatch-count"),
      processBtn: g<HTMLButtonElement>("abatch-process-btn"),
      downloadAll: g<HTMLButtonElement>("abatch-download-all"),
    },
    zipName: "media-converter-audio.zip",
    processButtonLabel: (n) => `${uiIcon("zap")}Process All Audio (${n})`,
    renderInputItem,
    process: async (file, onProgress) => {
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      try {
        const format = spec();
        const output = new Output({ format: format.makeFormat(), target: new BufferTarget() });
        const audio: ConversionAudioOptions = { forceTranscode: true, codec: format.codec };
        if (!format.lossless) audio.bitrate = parseInt(outBitrate.value) || 192_000;
        const sr = parseInt(outSampleRate.value);
        if (sr > 0) audio.sampleRate = sr;
        const ch = parseInt(outChannels.value);
        if (ch > 0) audio.numberOfChannels = ch;

        // Enhance Voice: AI denoise pre-pass and loudness measurement per file, then the filter chain
        const enhanceOptions = enhance.getOptions();
        if (enhanceOptions) {
          const track = await input.getPrimaryAudioTrack();
          if (!track) throw new Error("No audio track found.");
          const setup = await setupVoiceEnhance({
            track,
            options: enhanceOptions,
            span: null,
            ranges: [],
            onStatus: (message) => onProgress(0, message),
            isCancelled: () => false,
          });
          if (setup.sampleRate && audio.sampleRate && audio.sampleRate !== setup.sampleRate) {
            logger.log(`🧠 AI noise reduction works at ${setup.sampleRate} Hz; overriding ${audio.sampleRate} Hz for "${file.name}".`);
          }
          if (setup.sampleRate) audio.sampleRate = setup.sampleRate;
          audio.process = setup.wrap(audio.process);
        }

        // Audio only: drop any video/cover-art track
        const conversion = await Conversion.init({ input, output, audio, video: { discard: true }, tags: privacyTags() });
        if (!conversion.isValid) {
          conversion.discardedTracks.forEach((t) => logger.warn(`Track discarded: ${t.reason}`));
          throw new Error("No convertible audio track in this file.");
        }
        conversion.onProgress = (p) => onProgress(p, enhanceOptions ? "Enhancing voice…" : "Converting…");
        await conversion.execute();

        const buffer = (output.target as BufferTarget).buffer;
        if (!buffer) throw new Error("Conversion produced an empty buffer.");
        const blob = new Blob([buffer], { type: format.mime });
        const dot = file.name.lastIndexOf(".");
        const base = dot > 0 ? file.name.slice(0, dot) : file.name;
        return { blob, outName: `${base}.${format.ext}` };
      } finally {
        input.dispose();
      }
    },
  });

  return {
    start(files: File[]) {
      currentFiles = files;
      durations = new Map();
      engine.start(files);
      updateEstimate();
      void probeDurations(files);
    },
    dispose() {
      probeToken++;
      currentFiles = [];
      durations = new Map();
      engine.dispose();
    },
    setActive: engine.setActive,
    getFiles: engine.getFiles,
    isProcessing: engine.isProcessing,
  };
}

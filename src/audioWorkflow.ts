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
import { formatDuration } from "./shared";
import { estimateAudioBytes } from "./sizeEstimate";
import { uiProgressEnd, uiProgressStart } from "./uiKit";
import { createTrimController, type TrimRange } from "./trimController";
import { createEditedAudioProcess } from "./audioStretch";
import { showSectionExports, type SectionExport } from "./sectionResults";
import { peaksFromBuffer, waveformPaint } from "./timelineBackgrounds";
import { bindEnhanceControls, setupVoiceEnhance } from "./voiceEnhance";
import { createTranscriptPanel } from "./transcriptPanel";
import { bindPrivacySwitch, describeFindings, findingsFromTags, privacyTags, type PrivacyFinding } from "./privacy";

type CreateAudioWorkflowOptions = {
  /** Root to query into: `document` (standalone) or a `ShadowRoot` (component). */
  root: Document | ShadowRoot;
  formatBytes: (bytes: number, decimals?: number) => string;
  revealLoadedSection: () => void;
};

export function createAudioWorkflow({ root, formatBytes, revealLoadedSection }: CreateAudioWorkflowOptions) {
  function getElement<T extends HTMLElement>(id: string, expected: string): T {
    const el = root.getElementById(id);
    if (!el) throw new Error(`DOM element not found: #${id} (expected ${expected})`);
    return el as T;
  }

  const audioPreview = getElement<HTMLAudioElement>("audio-preview", "audio#audio-preview");
  const waveformCanvas = getElement<HTMLCanvasElement>("audio-waveform", "canvas#audio-waveform");
  const metaName = getElement<HTMLSpanElement>("audio-meta-name", "span");
  const metaSize = getElement<HTMLSpanElement>("audio-meta-size", "span");
  const metaDuration = getElement<HTMLSpanElement>("audio-meta-duration", "span");
  const metaCodec = getElement<HTMLSpanElement>("audio-meta-codec", "span");
  const metaSampleRate = getElement<HTMLSpanElement>("audio-meta-samplerate", "span");
  const metaChannels = getElement<HTMLSpanElement>("audio-meta-channels", "span");
  const metaBitrate = getElement<HTMLSpanElement>("audio-meta-bitrate", "span");
  const privacyFound = getElement<HTMLElement>("audio-privacy-found", "p");
  let privacyFindings: PrivacyFinding[] | null = null;
  const showPrivacy = () => (privacyFound.textContent = describeFindings(privacyFindings, true));
  bindPrivacySwitch(getElement<HTMLInputElement>("audio-privacy-strip", "input"), showPrivacy);

  const form = getElement<HTMLFormElement>("audio-form", "form#audio-form");
  const enableTrim = getElement<HTMLInputElement>("audio-enable-trim", "input");
  const trimTimelineHost = getElement<HTMLDivElement>("audio-trim-timeline", "div");

  const outFormat = getElement<HTMLSelectElement>("audio-out-format", "select");
  const outBitrate = getElement<HTMLSelectElement>("audio-out-bitrate", "select");
  const outSampleRate = getElement<HTMLSelectElement>("audio-out-samplerate", "select");
  const outChannels = getElement<HTMLSelectElement>("audio-out-channels", "select");

  const processBtn = getElement<HTMLButtonElement>("audio-process-btn", "button");
  const cancelBtn = getElement<HTMLButtonElement>("audio-cancel-btn", "button");
  const sizeEstimate = getElement<HTMLElement>("audio-size-estimate", "strong");
  const outputPlaceholder = getElement<HTMLElement>("audio-output-placeholder", "div");
  const progressSection = getElement<HTMLElement>("audio-progress-section", "section");
  const progressTitle = getElement<HTMLElement>("audio-progress-title", "span");
  const progressPct = getElement<HTMLElement>("audio-progress-pct", "strong");
  const progressBar = getElement<HTMLProgressElement>("audio-progress", "progress");
  const resultSection = getElement<HTMLElement>("audio-result-section", "section");
  const outputPreview = getElement<HTMLAudioElement>("audio-output-preview", "audio");
  const downloadAnchor = getElement<HTMLAnchorElement>("audio-download-anchor", "a");
  const outputSizeTag = getElement<HTMLElement>("audio-output-size-tag", "span");
  const downloadAnchorLabel = getElement<HTMLElement>("audio-download-anchor-label", "span");
  const sectionResults = getElement<HTMLElement>("audio-section-results", "ol");
  const trimSeparate = getElement<HTMLInputElement>("audio-trim-separate", "input");
  /** Object URLs of the last export's files (revoked on the next export or load). */
  const resultUrls: string[] = [];

  let currentFile: File | null = null;
  let currentInput: Input | null = null;
  let sourceDuration = 0;
  let currentConversion: Conversion | null = null;
  let cancelRequested = false;
  let objectUrl: string | null = null;
  const transcript = createTranscriptPanel(root, "audio", {
    getInput: () => currentInput,
    getFileName: () => currentFile?.name ?? null,
  });

  // Waveform state
  let peaks: { min: number; max: number }[] = [];
  let audioCtx: AudioContext | null = null;
  let loadSeq = 0;

  function revokeUrls() {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    resultUrls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  }

  function currentFormatSpec() {
    return AUDIO_FORMATS[outFormat.value] || AUDIO_FORMATS.mp3;
  }

  function updateSizeEstimate() {
    if (!sourceDuration) {
      sizeEstimate.textContent = "—";
      return;
    }
    let duration = sourceDuration;
    const ranges = audioTrim.getRanges();
    if (ranges?.length) duration = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);

    const bytes = estimateAudioBytes({
      duration,
      spec: currentFormatSpec(),
      bitrate: parseInt(outBitrate.value),
      sampleRate: parseInt(outSampleRate.value),
      channels: parseInt(outChannels.value),
    });
    sizeEstimate.textContent = "≈ " + formatBytes(bytes);
  }

  function updateFormatUI() {
    // Bitrate only applies to lossy formats
    outBitrate.disabled = currentFormatSpec().lossless;
    updateSizeEstimate();
  }

  // Mark output formats whose codec the browser can't encode (e.g. MP3 in Chrome)
  // and fall back to the first supported option.
  async function refreshFormatSupport() {
    await markSupportedAudioFormats(outFormat);
    updateFormatUI();
  }

  // --- Waveform ---
  function drawWaveform() {
    const w = waveformCanvas.clientWidth || 300;
    const h = waveformCanvas.clientHeight || 90;
    const dpr = window.devicePixelRatio || 1;
    waveformCanvas.width = Math.round(w * dpr);
    waveformCanvas.height = Math.round(h * dpr);
    const ctx = waveformCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const mid = h / 2;
    const amp = mid - 2;
    const color = getComputedStyle(waveformCanvas).color || "#ff6b81";

    if (peaks.length) {
      ctx.fillStyle = color;
      const n = peaks.length;
      for (let x = 0; x < w; x++) {
        const p = peaks[Math.floor((x / w) * n)] || { min: 0, max: 0 };
        const y1 = mid - p.max * amp;
        const y2 = mid - p.min * amp;
        ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
      }
    }

    // Dim the region outside the trim selection
    const range = audioTrim.getRange();
    if (range && sourceDuration) {
      const s = (range.start / sourceDuration) * w;
      const e = (range.end / sourceDuration) * w;
      ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
      ctx.fillRect(0, 0, Math.max(0, s), h);
      ctx.fillRect(Math.min(w, e), 0, w - Math.min(w, e), h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(s + 0.5, 0.5, Math.max(0, e - s) - 1, h - 1);
    }

    // Playhead
    if (sourceDuration && audioPreview.currentTime > 0) {
      const px = (audioPreview.currentTime / sourceDuration) * w;
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(px, 0, 1.5, h);
    }
  }

  async function buildWaveform(file: File, token: number) {
    peaks = [];
    drawWaveform();
    audioTrim.timeline.setBackground(null);
    try {
      const arr = await file.arrayBuffer();
      audioCtx ||= new (window.AudioContext || (window as any).webkitAudioContext)();
      const audioBuffer = await audioCtx.decodeAudioData(arr);
      if (token !== loadSeq) return; // a newer file was loaded meanwhile

      const buckets = 800;
      const ch = audioBuffer.getChannelData(0);
      const step = Math.max(1, Math.floor(ch.length / buckets));
      const next: { min: number; max: number }[] = [];
      for (let b = 0; b < buckets; b++) {
        let mn = 1;
        let mx = -1;
        const start = b * step;
        const end = Math.min(ch.length, start + step);
        for (let i = start; i < end; i++) {
          const v = ch[i];
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
        next.push(end > start ? { min: mn, max: mx } : { min: 0, max: 0 });
      }
      peaks = next;
      drawWaveform();
      audioTrim.timeline.setBackground(waveformPaint(peaksFromBuffer(audioBuffer), undefined, audioBuffer.duration));
    } catch (err) {
      logger.warn("Could not render audio waveform (format may be undecodable by WebAudio):", err);
    }
  }

  waveformCanvas.addEventListener("click", (e) => {
    if (!sourceDuration) return;
    const rect = waveformCanvas.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audioPreview.currentTime = frac * sourceDuration;
    drawWaveform();
  });

  audioPreview.addEventListener("timeupdate", () => drawWaveform());
  window.addEventListener("resize", () => drawWaveform());

  async function load(file: File) {
    dispose();
    currentFile = file;
    resultSection.style.display = "none";
    outputPlaceholder.style.display = "";
    progressSection.style.display = "none";

    objectUrl = URL.createObjectURL(file);
    audioPreview.src = objectUrl;

    // Decode + draw the waveform in parallel with metadata reads
    void buildWaveform(file, ++loadSeq);

    metaName.textContent = file.name;
    metaSize.textContent = formatBytes(file.size);

    try {
      currentInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      const format = await currentInput.getFormat();
      privacyFindings = null;
      showPrivacy();
      currentInput
        .getMetadataTags()
        .then((tags) => findingsFromTags(tags))
        .catch(() => [])
        .then((found) => {
          if (currentFile !== file) return;
          privacyFindings = found;
          showPrivacy();
        });
      logger.log(`Detected audio container: ${format.name} (${format.mimeType})`);

      const track = await currentInput.getPrimaryAudioTrack();
      if (!track) {
        metaCodec.textContent = "No audio track";
        logger.warn("No audio track found in this file.");
        revealLoadedSection();
        return;
      }

      const codec = await track.getCodec();
      sourceDuration = await currentInput.computeDuration();

      metaCodec.textContent = String(codec || "unknown").toUpperCase();
      metaDuration.textContent = formatDuration(sourceDuration);
      metaSampleRate.textContent = track.sampleRate ? `${track.sampleRate.toLocaleString()} Hz` : "-";
      metaChannels.textContent = String(track.numberOfChannels || "-");

      // Estimate source bitrate from file size / duration
      if (sourceDuration > 0) {
        const kbps = (file.size * 8) / sourceDuration / 1000;
        metaBitrate.textContent = `~${Math.round(kbps)} kbps`;
      } else {
        metaBitrate.textContent = "-";
      }

      // Init trim range to the full clip
      audioTrim.setDuration(sourceDuration);

      logger.log(`Loaded audio: "${file.name}" — ${formatDuration(sourceDuration)}, ${track.sampleRate}Hz, ${track.numberOfChannels}ch.`);
      revealLoadedSection();
      updateFormatUI();
    } catch (error: any) {
      logger.error("Error analyzing audio file: ", error);
      throw error;
    }
  }

  // --- Trim interactions ---
  const audioTrim = createTrimController({
    media: audioPreview,
    enable: enableTrim,
    host: trimTimelineHost,
    label: "Audio trim",
    sectionList: getElement<HTMLElement>("audio-trim-section-list", "ol"),
    addSectionButton: getElement<HTMLButtonElement>("audio-trim-add-section", "button"),
    totalLabel: getElement<HTMLElement>("audio-trim-total", "span"),
    onExportSection: (range, index) => void runAudioExport({ range, index }),
    onChange: () => {
      drawWaveform();
      updateSizeEstimate();
    },
  });

  // --- Format / estimate ---
  outFormat.addEventListener("change", updateFormatUI);

  // --- Voice enhancement ---
  const enhanceControls = bindEnhanceControls(root, "audio");

  form.addEventListener("input", updateSizeEstimate);
  form.addEventListener("change", updateSizeEstimate);

  // --- Conversion ---
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void runAudioExport(null);
  });

  let exportRunning = false;

  /**
   * Exports with every setting: the whole edit (`only` null, sections joined in
   * time order), or one Time Crop section on its own. With "Export sections as
   * separate files" on, the whole edit becomes one file per section.
   */
  async function runAudioExport(only: { range: TrimRange; index: number } | null) {
    if (!currentFile || !currentInput) {
      alert("Please load an audio file first.");
      return;
    }
    if (exportRunning) return;
    exportRunning = true;
    const sourceName = currentFile.name;

    processBtn.style.display = "none";
    cancelBtn.style.display = "";
    cancelRequested = false;
    progressSection.style.display = "block";
    resultSection.style.display = "none";
    outputPlaceholder.style.display = "none";
    uiProgressStart(progressSection, progressBar);
    progressPct.textContent = "";
    progressTitle.textContent = "Initializing audio pipeline...";

    try {
      const allRanges = sourceDuration ? audioTrim.getRanges() : null;
      const jobs: { ranges: TrimRange[] | null; index: number }[] = only
        ? [{ ranges: [only.range], index: only.index }]
        : trimSeparate.checked && allRanges && allRanges.length > 1
          ? allRanges.map((range, index) => ({ ranges: [range], index }))
          : [{ ranges: allRanges, index: -1 }];
      const results: SectionExport[] = [];
      for (let k = 0; k < jobs.length; k++) {
        const { ranges, index } = jobs[k];
        if (jobs.length > 1 || only) logger.log(`✂️ Exporting section ${index + 1}${jobs.length > 1 ? ` (${k + 1} of ${jobs.length})` : " on its own"}.`);
        const label = jobs.length > 1 ? `Section ${k + 1} of ${jobs.length}: ` : only ? `Section ${index + 1}: ` : "";
        results.push({ ...(await convertAudioJob(ranges, label)), range: ranges?.[0] ?? null, index });
        if (cancelRequested) throw new Error("Audio conversion canceled.");
      }

      showSectionExports({
        results,
        sourceName,
        bySection: only !== null || results.length > 1,
        anchor: downloadAnchor,
        anchorLabel: downloadAnchorLabel,
        singleLabel: "Download Processed Audio",
        sizeTag: outputSizeTag,
        list: sectionResults,
        player: outputPreview,
        urls: resultUrls,
      });
      const total = results.reduce((sum, r) => sum + r.blob.size, 0);
      logger.log(`🎉 Audio conversion complete! ${results.length > 1 ? `${results.length} files, ` : ""}Output: ${formatBytes(total)}.`);
      resultSection.style.display = "block";
      resultSection.scrollIntoView({ behavior: "smooth" });
    } catch (error: any) {
      if (cancelRequested || error.name === "ConversionCanceledError" || error.message?.includes("canceled")) {
        logger.warn("Audio conversion canceled.");
      } else {
        logger.error("Audio conversion failed: ", error);
        alert(`Audio conversion failed: ${error.message || error}`);
      }
    } finally {
      exportRunning = false;
      processBtn.style.display = "";
      cancelBtn.style.display = "none";
      progressSection.style.display = "none";
      uiProgressEnd(progressSection);
      if (resultSection.style.display === "none") outputPlaceholder.style.display = "";
      currentConversion = null;
    }
  }

  /**
   * One audio file from the kept ranges (null = the whole file). The conversion
   * spans the first range's start to the last one's end; with several ranges a
   * process hook drops the gaps and closes up the timeline (as in the video export).
   */
  async function convertAudioJob(ranges: TrimRange[] | null, label: string) {
    const spec = currentFormatSpec();
    const target = new BufferTarget();
    const output = new Output({ format: spec.makeFormat(), target });

    const audioConfig: ConversionAudioOptions = {
      forceTranscode: true,
      codec: spec.codec,
    };
    if (!spec.lossless) audioConfig.bitrate = parseInt(outBitrate.value) || 192000;
    const sr = parseInt(outSampleRate.value);
    if (sr > 0) audioConfig.sampleRate = sr;
    const ch = parseInt(outChannels.value);
    if (ch > 0) audioConfig.numberOfChannels = ch;

    const span = ranges?.length ? { start: ranges[0].start, end: ranges[ranges.length - 1].end } : undefined;
    if (ranges && ranges.length > 1) {
      audioConfig.process = createEditedAudioProcess(ranges, null, "stretch");
      logger.log(`Joining ${ranges.length} sections: ${ranges.map((r) => `${r.start.toFixed(2)}s–${r.end.toFixed(2)}s`).join(", ")}.`);
    }

    const enhance = enhanceControls.getOptions();
    if (enhance) {
      const track = await currentInput!.getPrimaryAudioTrack();
      if (!track) throw new Error("No audio track found.");
      const setup = await setupVoiceEnhance({
        track,
        options: enhance,
        span: span ?? null,
        ranges: ranges ?? [],
        onStatus: (message) => (progressTitle.textContent = label + message),
        isCancelled: () => cancelRequested,
      });
      if (setup.sampleRate) {
        if (audioConfig.sampleRate && audioConfig.sampleRate !== setup.sampleRate) {
          logger.log(`🧠 AI noise reduction works at ${setup.sampleRate} Hz; overriding the ${audioConfig.sampleRate} Hz output setting.`);
        }
        audioConfig.sampleRate = setup.sampleRate;
      }
      audioConfig.process = setup.wrap(audioConfig.process);
      logger.log(
        `🎙️ Voice enhance on${setup.denoised ? " (AI noise reduction)" : ""}${enhance.targetDb !== null ? `, loudness gain ${setup.gainDb >= 0 ? "+" : ""}${setup.gainDb.toFixed(1)} dB` : ""}.`,
      );
      progressTitle.textContent = `${label}Initializing audio pipeline...`;
    }

    currentConversion = await Conversion.init({ input: currentInput!, output, audio: audioConfig, trim: span, tags: privacyTags() });

    if (!currentConversion.isValid) {
      currentConversion.discardedTracks.forEach((t) => logger.warn(`Track discarded: ${t.reason}`));
      throw new Error("This audio format/codec combination is not supported.");
    }

    currentConversion.onProgress = (progress) => {
      const pct = Math.min(100, Math.round(progress * 100));
      progressBar.value = pct;
      progressPct.textContent = `${pct}%`;
      progressTitle.textContent = `${label}Transcoding audio (${pct}%)`;
    };

    logger.log(`🚀 Converting audio to ${spec.ext.toUpperCase()} (${spec.codec})...`);
    await currentConversion.execute();

    const buffer = target.buffer;
    if (!buffer) throw new Error("Conversion produced an empty buffer.");
    return { blob: new Blob([buffer], { type: spec.mime }), data: new Uint8Array(buffer), ext: spec.ext };
  }

  cancelBtn.addEventListener("click", async () => {
    cancelRequested = true;
    if (currentConversion) {
      logger.log("Requesting cancellation of audio conversion...");
      await currentConversion.cancel();
    }
  });

  function dispose() {
    transcript.reset();
    if (currentInput) {
      currentInput.dispose();
      currentInput = null;
    }
    revokeUrls();
    audioPreview.removeAttribute("src");
    outputPreview.removeAttribute("src");
    sourceDuration = 0;
    currentFile = null;
    loadSeq++; // invalidate any in-flight waveform decode
    peaks = [];
    drawWaveform();
  }

  function setActive(active: boolean) {
    if (!active) audioPreview.pause();
  }

  updateFormatUI();
  void refreshFormatSupport();

  return { load, dispose, setActive };
}

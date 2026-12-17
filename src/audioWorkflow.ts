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
import { createTrimController } from "./trimController";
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
  const trimControls = getElement<HTMLDivElement>("audio-trim-controls", "div");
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

  let currentFile: File | null = null;
  let currentInput: Input | null = null;
  let sourceDuration = 0;
  let currentConversion: Conversion | null = null;
  let cancelRequested = false;
  let objectUrl: string | null = null;
  let outputUrl: string | null = null;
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
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      outputUrl = null;
    }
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
    const range = audioTrim.getRange();
    if (range && range.end > range.start) duration = range.end - range.start;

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
    controlsGroup: trimControls,
    host: trimTimelineHost,
    label: "Audio trim",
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
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentFile || !currentInput) {
      alert("Please load an audio file first.");
      return;
    }

    processBtn.style.display = "none";
    cancelBtn.style.display = "inline-block";
    cancelRequested = false;
    progressSection.style.display = "block";
    resultSection.style.display = "none";
    outputPlaceholder.style.display = "none";
    uiProgressStart(progressSection, progressBar);
    progressPct.textContent = "";
    progressTitle.textContent = "🎵 Initializing audio pipeline...";

    try {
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

      const trim =
        sourceDuration ? (audioTrim.getRange() ?? undefined) : undefined;

      const enhance = enhanceControls.getOptions();
      if (enhance) {
        const track = await currentInput.getPrimaryAudioTrack();
        if (!track) throw new Error("No audio track found.");
        const setup = await setupVoiceEnhance({
          track,
          options: enhance,
          span: trim ?? null,
          ranges: trim ? [trim] : [],
          onStatus: (message) => (progressTitle.textContent = message),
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
        progressTitle.textContent = "🎵 Initializing audio pipeline...";
      }

      currentConversion = await Conversion.init({ input: currentInput, output, audio: audioConfig, trim, tags: privacyTags() });

      if (!currentConversion.isValid) {
        currentConversion.discardedTracks.forEach((t) => logger.warn(`Track discarded: ${t.reason}`));
        throw new Error("This audio format/codec combination is not supported.");
      }

      currentConversion.onProgress = (progress) => {
        const pct = Math.min(100, Math.round(progress * 100));
        progressBar.value = pct;
        progressPct.textContent = `${pct}%`;
        progressTitle.textContent = `🎵 Transcoding audio (${pct}%)`;
      };

      logger.log(`🚀 Converting audio to ${spec.ext.toUpperCase()} (${spec.codec})...`);
      await currentConversion.execute();

      const buffer = target.buffer;
      if (!buffer) throw new Error("Conversion produced an empty buffer.");

      const blob = new Blob([buffer], { type: spec.mime });
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputUrl = URL.createObjectURL(blob);

      const dot = currentFile.name.lastIndexOf(".");
      const base = dot > 0 ? currentFile.name.slice(0, dot) : currentFile.name;
      downloadAnchor.href = outputUrl;
      downloadAnchor.download = `${base}_web_export.${spec.ext}`;
      outputPreview.src = outputUrl;
      outputSizeTag.textContent = `Size: ${formatBytes(blob.size)}`;

      logger.log(`🎉 Audio conversion complete! Output: ${formatBytes(blob.size)} (${spec.ext.toUpperCase()}).`);
      resultSection.style.display = "block";
      resultSection.scrollIntoView({ behavior: "smooth" });
    } catch (error: any) {
      if (error.name === "ConversionCanceledError" || error.message?.includes("canceled")) {
        logger.warn("Audio conversion canceled.");
      } else {
        logger.error("Audio conversion failed: ", error);
        alert(`Audio conversion failed: ${error.message || error}`);
      }
    } finally {
      processBtn.style.display = "inline-block";
      cancelBtn.style.display = "none";
      progressSection.style.display = "none";
      uiProgressEnd(progressSection);
      if (resultSection.style.display === "none") outputPlaceholder.style.display = "";
      currentConversion = null;
    }
  });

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

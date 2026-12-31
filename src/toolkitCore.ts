import { addLogSink, captureConsole, clearLogSinks, logger } from "./logger";
import {
  Input,
  ALL_FORMATS,
  BlobSource,
  VideoSampleSink,
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  AudioBufferSource,
  Conversion,
  QUALITY_MEDIUM,
  type ConversionVideoOptions,
  type ConversionAudioOptions,
  type Rotation,
  type AudioCodec,
  type VideoCodec,
} from "mediabunny";
import { createImageWorkflow } from "./imageWorkflow";
import { createAudioWorkflow } from "./audioWorkflow";
import { createImageBatchWorkflow } from "./imageBatchWorkflow";
import { createVideoBatchWorkflow } from "./videoBatchWorkflow";
import { createAudioBatchWorkflow } from "./audioBatchWorkflow";
import { createFileOrganizerWorkflow } from "./fileOrganizerWorkflow";
import { createFolderWorkspace, type FolderWorkspace } from "./folderWorkspace";
import { createKeptParts } from "./keptParts";
import type { TrimRange } from "./trimController";
import { createProjectAutosave, editorAutosaveSource, type ProjectAutosave, type ProjectAutosaveOptions } from "./projectAutosave";
import { pickLinkedFiles, takeDroppedFiles } from "./projectStore";
import { createTimelineWorkflow, type TimelineStart } from "./timelineWorkflow";
import { showSectionExports } from "./sectionResults";
import { createCropEditor } from "./cropEditor";
import { executeCancelable } from "./cancelableConversion";
import { createCropProcess, type CropFrameRect } from "./cropProcess";
import { aspectCropRect, createLetterboxProcess, lockRectAspect, type SocialTarget } from "./socialFormat";
import { createSocialPanel } from "./socialPanel";
import { createFollowPanel } from "./followPanel";
import type { CropPath } from "./subjectTracking";
import { createTimelapseProcess, type TimelapseFrameMode } from "./timelapse";
import { createEditedAudioProcess, type AudioSpeedMode } from "./audioStretch";
import { bindEnhanceControls, setupVoiceEnhance } from "./voiceEnhance";
import { createSectionMapper, editedTimeAt, sliceAudioBuffer } from "./sectionJoin";
import { bindPrivacySwitch, describeFindings, findingsFromTags, privacyOutputTags, privacyTags, type PrivacyFinding } from "./privacy";
import { createVideoAudioPanel } from "./videoAudioPanel";
import { extractAudio } from "./audioExtract";
import { createGifPanel } from "./gifPanel";
import { createFramePanel } from "./framePanel";
import { createScenePanel } from "./scenePanel";
import { mountOutputFolderPanel } from "./outputFolderPanel";
import { createCaptionPanel } from "./captionPanel";
import { bindBgRemoveControls } from "./bgRemoveControls";
import { createBackgroundMatter } from "./backgroundRemoval";
import { createBackgroundProcess, createFrameCompositor, transparencyProblem } from "./videoBackground";
import { createTranscriptEditPanel } from "./transcriptEditPanel";
import { createTranscriptPanel } from "./transcriptPanel";
import { createCaptionProcess } from "./captions";
import { AUDIO_FORMATS, markSupportedAudioFormats } from "./audioFormats";
import { createScreenCapture } from "./screenCapture";
import { createCameraCapture } from "./cameraCapture";
import { createFrameUpscaler, getUpscaleBackend, OUTPUT_SCALE, type UpscaleModelId } from "./upscaler";
import { createUpscaleProcess, type UpscaleResizeTarget } from "./videoUpscale";
import { createFrameInterpolator, createInterpolationProcess } from "./frameInterpolation";
import {
  formatBytes,
  formatDuration,
  QUALITY_MAP,
  QUALITY_LABELS,
  QUALITY_DESC,
  QUALITY_RATE,
  populateVideoCodecs,
} from "./shared";
import { estimateStreamBytes, estimateVideoBitrate } from "./sizeEstimate";
import { uiProgressEnd, uiProgressStart, uiBindRanges } from "./uiKit";

/**
 * A root to query into. Both `Document` and `ShadowRoot` implement
 * `getElementById`, so the same wiring works for the standalone page and for
 * the shadow-DOM web component.
 */
export type ToolkitRoot = Document | ShadowRoot;

export interface MountToolkitOptions {
  /** Element that carries the `data-theme` attribute (html element for the
   *  standalone site, an in-shadow wrapper for the web component). */
  themeElement: HTMLElement;
  /**
   * Mirror every console message (including the host page's and libraries')
   * into the diagnostics panels. Off by default so an embedded component only
   * shows its own logs; the standalone site turns it on.
   */
  captureConsole?: boolean;
  /**
   * Back up the cuts of a video in this browser and offer to resume it. Off by
   * default: an embedded component would keep copies of videos in the host
   * page's storage. An object replaces its parts (tests).
   */
  autosave?: boolean | Pick<ProjectAutosaveOptions, "store" | "freeSpace">;
}

interface PanelGroup {
  title: string;
  panelIds: string[];
}

function organizePanels(root: ToolkitRoot, formId: string, groups: PanelGroup[]) {
  const form = root.getElementById(formId);
  if (!form) throw new Error(`Unable to organize missing settings form #${formId}.`);

  groups.forEach((group, index) => {
    const section = document.createElement("section");
    const heading = document.createElement("h4");
    const headingId = `${formId}-group-${index}`;

    section.className = "settings-group";
    section.setAttribute("aria-labelledby", headingId);
    heading.id = headingId;
    heading.className = "settings-group-heading";
    heading.textContent = group.title;
    section.append(heading);

    group.panelIds.forEach((panelId) => {
      const panel = root.getElementById(panelId);
      if (!panel) throw new Error(`Unable to organize missing settings panel #${panelId}.`);
      section.append(panel);
    });

    form.append(section);
  });
}

function moveExportPanels(root: ToolkitRoot, targetId: string, headingText: string, panelIds: string[]) {
  const target = root.getElementById(targetId);
  if (!target) throw new Error(`Unable to find export panel target #${targetId}.`);

  const heading = document.createElement("h4");
  heading.className = "settings-group-heading export-group-heading";
  heading.textContent = headingText;
  target.append(heading);

  panelIds.forEach((panelId) => {
    const panel = root.getElementById(panelId);
    if (!panel) throw new Error(`Unable to move missing export panel #${panelId}.`);
    target.append(panel);
  });
}

/**
 * Wire up the entire MediaBunny toolkit inside `root`. The markup (see
 * toolkitTemplate.ts) must already be present in `root` before calling this.
 */
export function mountToolkit(root: ToolkitRoot, { themeElement, captureConsole: captureAll = false, autosave = false }: MountToolkitOptions) {
  if (captureAll) captureConsole();
  // Slider fills and auto readouts for every .ui-range in the markup
  uiBindRanges(root);
  // Optional output folder for every export (nav control); download links save into it while set
  mountOutputFolderPanel(root);

  organizePanels(root, "conversion-form", [
    {
      title: "Editing",
      panelIds: ["panel-trim", "panel-scenes", "panel-transcript-edit", "panel-crop", "panel-video-social"],
    },
    {
      title: "Video output",
      panelIds: [
        "panel-codec",
        "panel-resize",
        "panel-rotation",
        "panel-resample",
        "panel-compression",
      ],
    },
    {
      title: "Audio output",
      panelIds: ["panel-audio"],
    },
    {
      title: "Enhancements",
      panelIds: ["panel-upscale", "panel-video-bg-remove", "panel-rife", "panel-video-enhance"],
    },
    {
      title: "Additions",
      panelIds: ["panel-video-audio", "panel-captions"],
    },
  ]);
  moveExportPanels(root, "video-extra-exports", "Additional exports", ["panel-extract-audio", "panel-gif", "panel-frame", "panel-video-transcript"]);

  organizePanels(root, "image-form", [
    {
      title: "Editing",
      panelIds: ["panel-img-rotation", "panel-img-crop", "panel-img-social", "panel-img-upscale", "panel-img-bg-remove", "panel-img-resize", "panel-img-redact"],
    },
    {
      title: "Image output",
      panelIds: ["panel-img-format"],
    },
  ]);
  moveExportPanels(root, "image-extra-exports", "Additional exports", ["panel-img-base64"]);

  organizePanels(root, "audio-form", [
    {
      title: "Editing",
      panelIds: ["panel-audio-trim"],
    },
    {
      title: "Audio output",
      panelIds: ["panel-audio-output"],
    },
    {
      title: "Enhancements",
      panelIds: ["panel-audio-enhance"],
    },
  ]);

  // --- System Logging Interceptor ---
  // There is one log panel per output column (video + image). The console tee
  // fans out to every registered sink, so both panels mirror the same output.
  const logConsoles = [
    root.getElementById("log-console"),
    root.getElementById("log-console-img"),
    root.getElementById("log-console-audio"),
    root.getElementById("log-console-batch"),
    root.getElementById("log-console-vbatch"),
    root.getElementById("log-console-abatch"),
  ].filter((el): el is HTMLPreElement => el != null);
  logConsoles.forEach((el) => addLogSink(el));

  const clearButtons = [
    root.getElementById("clear-console-btn"),
    root.getElementById("clear-console-btn-img"),
    root.getElementById("clear-console-btn-audio"),
    root.getElementById("clear-console-btn-batch"),
    root.getElementById("clear-console-btn-vbatch"),
    root.getElementById("clear-console-btn-abatch"),
  ].filter((el): el is HTMLButtonElement => el != null);
  clearButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      clearLogSinks("System diagnostic logger cleared. Ready for next operation.");
    });
  });

  // --- DOM References ---
  const themeToggle = root.getElementById("theme-toggle") as HTMLButtonElement;
  const themeIconMoon = root.getElementById("theme-icon-moon") as any;
  const themeIconSun = root.getElementById("theme-icon-sun") as any;

  const dropzone = root.getElementById("dropzone") as HTMLDivElement;
  const dropzoneStatus = root.getElementById("dropzone-status") as HTMLParagraphElement;
  const loadError = root.getElementById("load-error") as HTMLParagraphElement;
  const videoFileInput = root.getElementById("video-file-input") as HTMLInputElement;

  const loadedFileSection = root.getElementById("loaded-file-section") as HTMLElement;
  const featureOverview = root.getElementById("feature-overview") as HTMLElement;
  const videoWorkspace = root.getElementById("video-workspace") as HTMLElement;
  const imageWorkspace = root.getElementById("image-workspace") as HTMLElement;
  const audioWorkspace = root.getElementById("audio-workspace") as HTMLElement;
  const batchWorkspace = root.getElementById("batch-workspace") as HTMLElement;
  const videoBatchWorkspace = root.getElementById("video-batch-workspace") as HTMLElement;
  const audioBatchWorkspace = root.getElementById("audio-batch-workspace") as HTMLElement;
  const timelineWorkspace = root.getElementById("timeline-workspace") as HTMLElement;
  const organizerWorkspace = root.getElementById("organizer-workspace") as HTMLElement;
  const previewVideo = root.getElementById("preview-video") as HTMLVideoElement;
  const trimBackup = root.getElementById("trim-backup") as HTMLElement;

  // Metadata Elements
  const metaName = root.getElementById("meta-name") as HTMLSpanElement;
  const metaSize = root.getElementById("meta-size") as HTMLSpanElement;
  const metaDuration = root.getElementById("meta-duration") as HTMLSpanElement;
  const metaResolution = root.getElementById("meta-resolution") as HTMLSpanElement;
  const metaAspect = root.getElementById("meta-aspect") as HTMLSpanElement;
  const metaVcodec = root.getElementById("meta-vcodec") as HTMLSpanElement;
  const metaFps = root.getElementById("meta-fps") as HTMLSpanElement;
  const metaAtrack = root.getElementById("meta-atrack") as HTMLSpanElement;
  const metaTags = root.getElementById("meta-tags") as HTMLPreElement;
  const videoPrivacyFound = root.getElementById("video-privacy-found") as HTMLElement;
  let videoPrivacyFindings: PrivacyFinding[] | null = null;
  const showVideoPrivacy = () => (videoPrivacyFound.textContent = describeFindings(videoPrivacyFindings, true));
  bindPrivacySwitch(root.getElementById("video-privacy-strip") as HTMLInputElement, showVideoPrivacy);

  // Form Toggles & Groups
  const conversionForm = root.getElementById("conversion-form") as HTMLFormElement;

  const enableResize = root.getElementById("enable-resize") as HTMLInputElement;
  const resizePreset = root.getElementById("resize-preset") as HTMLSelectElement;
  const resizeWidth = root.getElementById("resize-width") as HTMLInputElement;
  const resizeHeight = root.getElementById("resize-height") as HTMLInputElement;
  const preserveAspect = root.getElementById("preserve-aspect") as HTMLInputElement;
  const resizeFit = root.getElementById("resize-fit") as HTMLSelectElement;

  // AI upscale
  const enableUpscale = root.getElementById("enable-upscale") as HTMLInputElement;
  const upscaleModel = root.getElementById("upscale-model") as HTMLSelectElement;
  const upscaleStatus = root.getElementById("upscale-status") as HTMLElement;

  // AI frame interpolation (RIFE)
  const enableRife = root.getElementById("enable-rife") as HTMLInputElement;
  const rifeSourceFps = root.getElementById("rife-source-fps") as HTMLElement;
  const rifeSpeed = root.getElementById("rife-speed") as HTMLSelectElement;
  const rifeFps = root.getElementById("rife-fps") as HTMLSelectElement;
  const rifeAudioWrap = root.getElementById("rife-audio-wrap") as HTMLElement;
  const rifeAudio = root.getElementById("rife-audio") as HTMLSelectElement;
  const rifeSummary = root.getElementById("rife-summary") as HTMLElement;
  const rifePresetSmooth = root.getElementById("rife-preset-smooth") as HTMLButtonElement;
  const rifePresetSlowmo = root.getElementById("rife-preset-slowmo") as HTMLButtonElement;
  const panelResample = root.getElementById("panel-resample") as HTMLElement;

  // Format & Quality
  const outFormat = root.getElementById("out-format") as HTMLSelectElement;
  const outVcodec = root.getElementById("out-vcodec") as HTMLSelectElement;
  const outQuality = root.getElementById("out-quality") as HTMLInputElement;
  const outQualityVal = root.getElementById("out-quality-val") as HTMLSpanElement;
  const outQualityRate = root.getElementById("out-quality-rate") as HTMLSpanElement;
  const qualityHelp = root.getElementById("quality-help") as HTMLSpanElement;
  const fastCopyTag = root.getElementById("fast-copy-tag") as HTMLInputElement;

  // Settings panels/options hidden when Fast Copy (no re-encode) is active
  const encodingPanels = [
    "panel-crop",
    "panel-video-social",
    "panel-upscale",
    "panel-video-bg-remove",
    "panel-rife",
    "panel-resize",
    "video-codec-controls",
    "panel-compression",
    "panel-rotation",
    "panel-resample",
  ].map((id) => root.getElementById(id) as HTMLElement | null);

  // Spatial crop controls + preview overlay
  const enableCropVideo = root.getElementById("enable-crop-video") as HTMLInputElement;
  const cropX = root.getElementById("crop-x") as HTMLInputElement;
  const cropY = root.getElementById("crop-y") as HTMLInputElement;
  const cropW = root.getElementById("crop-w") as HTMLInputElement;
  const cropH = root.getElementById("crop-h") as HTMLInputElement;
  const cropFullBtn = root.getElementById("crop-full") as HTMLButtonElement;
  const cropSquareBtn = root.getElementById("crop-square") as HTMLButtonElement;
  const audioTranscodeOption = root.querySelector('label[for="audio-mode-transcode"]') as HTMLElement | null;
  const rotateCorrection = root.getElementById("rotate-correction") as HTMLSelectElement;
  const allowRotMetadata = root.getElementById("allow-rot-metadata") as HTMLInputElement;

  // Frame Rate Resampling
  const enableFps = root.getElementById("enable-fps") as HTMLInputElement;
  const targetFps = root.getElementById("target-fps") as HTMLSelectElement;
  const fpsMode = root.getElementById("fps-mode") as HTMLSelectElement;
  const fpsModeWrap = root.getElementById("fps-mode-wrap") as HTMLElement;

  // Speed change / time-lapse
  const enableSpeed = root.getElementById("enable-speed") as HTMLInputElement;
  const speedFactor = root.getElementById("speed-factor") as HTMLSelectElement;
  const speedCustomWrap = root.getElementById("speed-custom-wrap") as HTMLElement;
  const speedCustom = root.getElementById("speed-custom") as HTMLInputElement;
  const speedFrames = root.getElementById("speed-frames") as HTMLSelectElement;
  const speedAudio = root.getElementById("speed-audio") as HTMLSelectElement;
  const speedOutputLength = root.getElementById("speed-output-length") as HTMLElement;

  // Custom Bitrate Elements
  const useCustomBitrate = root.getElementById("use-custom-bitrate") as HTMLInputElement;
  const customBitrate = root.getElementById("custom-bitrate") as HTMLInputElement;
  const customBitrateMbpsLabel = root.getElementById("custom-bitrate-mbps-label") as HTMLSpanElement;

  // Audio Handlers
  const audioModeCopy = root.getElementById("audio-mode-copy") as HTMLInputElement;
  const audioModeTranscode = root.getElementById("audio-mode-transcode") as HTMLInputElement;
  const audioModeMute = root.getElementById("audio-mode-mute") as HTMLInputElement;
  const audioTranscodeControls = root.getElementById("audio-transcode-controls") as HTMLDivElement;
  const audioCodec = root.getElementById("audio-codec") as HTMLSelectElement;
  const audioBitrate = root.getElementById("audio-bitrate") as HTMLSelectElement;
  const audioChannels = root.getElementById("audio-channels") as HTMLSelectElement;
  const audioSamplerate = root.getElementById("audio-samplerate") as HTMLSelectElement;
  const voiceEnhance = bindEnhanceControls(root, "video");

  // Execution elements
  const convertBtn = root.getElementById("convert-btn") as HTMLButtonElement;
  const cancelBtn = root.getElementById("cancel-btn") as HTMLButtonElement;
  const progressSection = root.getElementById("progress-section") as HTMLElement;
  const progressTitle = root.getElementById("progress-title") as HTMLSpanElement;
  const progressPercentage = root.getElementById("progress-percentage") as HTMLElement;
  const conversionProgress = root.getElementById("conversion-progress") as HTMLProgressElement;
  const progressTimeProcessed = root.getElementById("progress-time-processed") as HTMLSpanElement;
  const progressSpeed = root.getElementById("progress-speed") as HTMLSpanElement;

  // Result Block
  const resultSection = root.getElementById("result-section") as HTMLElement;
  const downloadAnchor = root.getElementById("download-anchor") as HTMLAnchorElement;
  // Last exported video, kept as a Blob so the phone share sheet can get a File synchronously from the tap
  let lastVideoExport: { blob: Blob; name: string } | null = null;
  const downloadAnchorLabel = root.getElementById("download-anchor-label") as HTMLElement;
  const sectionResults = root.getElementById("section-results") as HTMLOListElement;
  const resultUrls: string[] = [];
  const outputSizeTag = root.getElementById("output-size-tag") as HTMLSpanElement;
  const outputVideo = root.getElementById("output-video") as HTMLVideoElement;
  const outputPlaceholder = root.getElementById("output-placeholder") as HTMLElement;

  const imageResultSection = root.getElementById("image-result-section") as HTMLElement;

  // --- State Management ---
  let currentFile: File | null = null;
  let currentSourceInput: Input | null = null;
  const videoTranscript = createTranscriptPanel(root, "video", {
    getInput: () => currentSourceInput,
    getFileName: () => currentFile?.name ?? null,
  });
  let sourceVideoWidth: number = 0;
  let sourceVideoHeight: number = 0;
  // True when the container's declared frame size disagrees with the decoded frames
  let sourceSizeMismatch = false;
  let sourceVideoDuration: number = 0;
  let sourceFps: number = 0;
  let sourceHasAudio: boolean = false;
  let currentActiveConversion: Conversion | null = null;
  let voiceCancelRequested = false;
  let addedAudioPanel: ReturnType<typeof createVideoAudioPanel> | null = null;
  let audioMixAbort: AbortController | null = null;

  type MediaKind = "video" | "image" | "audio" | "batch" | "vbatch" | "abatch" | "timeline" | "organizer";
  let imageWorkflow: ReturnType<typeof createImageWorkflow> | null = null;
  let audioWorkflow: ReturnType<typeof createAudioWorkflow> | null = null;
  let imageBatchWorkflow: ReturnType<typeof createImageBatchWorkflow> | null = null;
  let videoBatchWorkflow: ReturnType<typeof createVideoBatchWorkflow> | null = null;
  let audioBatchWorkflow: ReturnType<typeof createAudioBatchWorkflow> | null = null;
  let timelineWorkflow: ReturnType<typeof createTimelineWorkflow> | null = null;
  const backToClips = root.getElementById("back-to-clips") as HTMLButtonElement;
  /** The video made on the timeline that is open in the editor, while its clips stay loaded there (Back to timeline). */
  let joinedFile: File | null = null;
  /** Backs up the cuts while they're edited, when the page asked for it. */
  let projectAutosave: ProjectAutosave | null = null;

  // --- Frame Interpolation / Blending State ---
  interface InterpolationState {
    lastSample: any | null;
    nextOutputTimestamp: number;
    isFirstFrame: boolean;
    blendCanvas: HTMLCanvasElement | null;
    blendCtx: CanvasRenderingContext2D | null;
  }

  let intState: InterpolationState = {
    lastSample: null,
    nextOutputTimestamp: 0,
    isFirstFrame: true,
    blendCanvas: null,
    blendCtx: null,
  };

  /** Closes the frame AI interpolation holds between calls; set while a conversion uses it. */
  let releaseInterpolation: (() => void) | null = null;

  function resetInterpolationState() {
    releaseInterpolation?.();
    releaseInterpolation = null;
    if (intState.lastSample) {
      try {
        intState.lastSample.close();
      } catch {
        // already closed
      }
    }
    intState = {
      lastSample: null,
      nextOutputTimestamp: 0,
      isFirstFrame: true,
      blendCanvas: null,
      blendCtx: null,
    };
  }

  // --- Theme Toggle Implementation ---
  function initializeTheme() {
    const savedTheme =
      localStorage.getItem("theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    themeElement.setAttribute("data-theme", savedTheme);
    updateThemeIcons(savedTheme);
  }

  function updateThemeIcons(theme: string) {
    if (theme === "dark") {
      themeIconMoon.style.display = "none";
      themeIconSun.style.display = "inline-block";
    } else {
      themeIconMoon.style.display = "inline-block";
      themeIconSun.style.display = "none";
    }
  }

  themeToggle.addEventListener("click", () => {
    const currentTheme = themeElement.getAttribute("data-theme") || "light";
    const newTheme = currentTheme === "light" ? "dark" : "light";
    themeElement.setAttribute("data-theme", newTheme);
    localStorage.setItem("theme", newTheme);
    updateThemeIcons(newTheme);
  });

  initializeTheme();

  function revealLoadedSection() {
    featureOverview.hidden = true;
    projectAutosave?.hideCard();
    loadedFileSection.style.display = "block";
    loadedFileSection.scrollIntoView({ behavior: "smooth" });
  }

  imageWorkflow = createImageWorkflow({
    root,
    formatBytes,
    revealLoadedSection,
  });

  audioWorkflow = createAudioWorkflow({
    root,
    formatBytes,
    revealLoadedSection,
  });

  imageBatchWorkflow = createImageBatchWorkflow({ root });
  videoBatchWorkflow = createVideoBatchWorkflow({ root });
  audioBatchWorkflow = createAudioBatchWorkflow({ root });
  // The folder workspace: the organizer's folder panel + preview + Send to, and trips into editors and back
  let folderWorkspace: FolderWorkspace | null = null;
  /** True while files from the folder workspace are being opened (so they keep the docked panel). */
  let openingFromFolder = false;
  const fileOrganizerWorkflow = createFileOrganizerWorkflow({
    root,
    onSelectionChange: (current, selection) => folderWorkspace?.selectionChanged(current, selection),
    onOpenFile: (file) => folderWorkspace?.edit(file),
    onSourceChange: (stack) => folderWorkspace?.sourceChanged(stack),
    onDestinationChange: () => folderWorkspace?.destinationChanged(),
  });
  const workspaceElements: Record<string, HTMLElement> = {
    video: videoWorkspace,
    image: imageWorkspace,
    audio: audioWorkspace,
    batch: batchWorkspace,
    vbatch: videoBatchWorkspace,
    abatch: audioBatchWorkspace,
    timeline: timelineWorkspace,
  };
  folderWorkspace = createFolderWorkspace({
    root,
    organizer: fileOrganizerWorkflow,
    show: () => {
      cameraCapture.close();
      setWorkspaceMode("organizer");
      revealLoadedSection();
    },
    openFiles: async (files) => {
      openingFromFolder = true;
      try {
        await handleFiles(files);
      } finally {
        openingFromFolder = false;
      }
    },
    openTimeline: async (files) => openTimeline(files.map((file) => ({ file }))),
    workspaceElement: (kind) => workspaceElements[kind] ?? null,
    canLeave: () => {
      if (isLoading || fileOrganizerWorkflow.isMoving()) return false;
      if (currentActiveConversion || videoBatchWorkflow?.isProcessing() || audioBatchWorkflow?.isProcessing()) {
        alert("Finish or cancel the current conversion before opening another file.");
        return false;
      }
      return true;
    },
  });

  /** Opens a joined video in the editor, or returns to it, keeping its clips loaded for Back to timeline. */
  async function openJoined(file: File) {
    // Same cuts as before: the editor still has this video open, with every edit in place
    if (file === joinedFile && currentFile === file) {
      showWorkspace("video");
      backToClips.focus();
      return;
    }
    joinedFile = file;
    // Joined clips from the folder workspace are still its files: keep its panel and destination
    openingFromFolder = true;
    let failure: unknown = null;
    try {
      await withLoadingIndicator([file], () => handleFileLoad(file), (error) => (failure = error));
    } finally {
      openingFromFolder = false;
    }
    if (failure) {
      joinedFile = null;
      showWorkspace("timeline");
      throw failure;
    }
    // withLoadingIndicator can decline (e.g. a file transfer is running)
    if (currentFile !== file) joinedFile = null;
  }

  function startBatch(files: File[]) {
    if (!files.length) { goHome(); return; }
    setWorkspaceMode("vbatch");
    videoBatchWorkflow?.start(files);
    root.getElementById("vbatch-mode-batch")?.focus();
  }

  /** Shows an empty timeline and follows it for autosave. */
  function showTimeline() {
    setWorkspaceMode("timeline");
    revealLoadedSection();
  }
  function openTimeline(from: TimelineStart[]) {
    showTimeline();
    // Followed before the clips are in, so cuts brought along are backed up
    void timelineWorkflow?.start(from);
    if (timelineWorkflow) projectAutosave?.track(timelineWorkflow.autosave);
    root.getElementById("timeline-mode")?.focus({ preventScroll: true });
  }
  timelineWorkflow = createTimelineWorkflow({
    root,
    onLeave: (files) => (files.length === 1 ? void withLoadingIndicator(files, () => handleFileLoad(files[0])) : startBatch(files)),
    async onEdit(file, captions, captionStyle) {
      const returning = file === joinedFile && currentFile === file;
      await openJoined(file);
      if (!returning && currentFile === file) captionPanel.useCaptions(captions, captionStyle);
    },
    onChange: () => projectAutosave?.changed(),
    linkFiles: () => !!projectAutosave,
  });
  backToClips.addEventListener("click", () => {
    if (videoExportRunning || currentActiveConversion || addedAudioPanel?.isLoading()) {
      alert("Finish or cancel the export or recording before going back to the timeline.");
      return;
    }
    // The editor keeps everything, for returning without changing a cut
    previewVideo.pause();
    outputVideo.pause();
    showWorkspace("timeline");
    timelineWorkspace.scrollIntoView({ block: "start" });
    root.getElementById("timeline-edit")?.focus({ preventScroll: true });
  });
  root.getElementById("vbatch-timeline")!.addEventListener("click", () => {
    if (videoBatchWorkflow?.isProcessing()) {
      alert("Finish processing the batch before putting its clips on the timeline.");
      return;
    }
    openTimeline((videoBatchWorkflow?.getFiles() ?? []).map((file) => ({ file })));
  });
  // The open video, with the parts that were kept as separate clips
  root.getElementById("trim-to-timeline")!.addEventListener("click", () => {
    if (!currentFile || isLoading) return;
    if (videoExportRunning || currentActiveConversion || addedAudioPanel?.isLoading()) {
      alert("Finish or cancel the export or recording before opening the timeline.");
      return;
    }
    const file = currentFile;
    openTimeline(keptParts.getRanges()?.map(({ start, end }) => ({ file, start, end })) ?? [{ file }]);
  });

  // Screen recordings (video) and screenshots (PNG) load like a dropped file
  // (bypasses the isLoading guard so a finished capture is never dropped)
  createScreenCapture({ root, onCaptured: (file) => withLoadingIndicator([file], () => handleFileLoad(file)) });
  const cameraCapture = createCameraCapture({
    root,
    onCaptured: (file) => withLoadingIndicator([file], () => handleFileLoad(file)),
  });
  root.getElementById("organizer-open")!.addEventListener("click", () => {
    if (isLoading || fileOrganizerWorkflow.isMoving()) return;
    if (currentActiveConversion || videoBatchWorkflow?.isProcessing() || audioBatchWorkflow?.isProcessing()) {
      alert("Finish or cancel the current conversion before organizing files.");
      return;
    }
    cameraCapture.close();
    setWorkspaceMode("organizer");
    revealLoadedSection();
    root.getElementById("organizer-source")?.focus({ preventScroll: true });
  });

  // --- Loading indicator ---
  // Parsing a large file can take a while (duration/packet scans), so show
  // feedback in the drop zone and ignore new files until it's done.
  let isLoading = false;

  async function withLoadingIndicator(
    files: File[],
    load: () => Promise<void>,
    // A file that can't be opened returns to the start screen with an explanation
    onFailure = (error: unknown) => showLoadError(loadFailureMessage(files, error)),
  ) {
    if (fileOrganizerWorkflow.isMoving()) {
      alert("Finish or cancel the file transfer before opening media.");
      return;
    }
    // Opening a file leaves the start screen, so turn off the camera if it's on
    cameraCapture.close();
    // A file from anywhere but the folder workspace sends the folder panel home
    if (!openingFromFolder) folderWorkspace?.release();
    loadError.hidden = true;
    isLoading = true;
    dropzoneStatus.textContent =
      files.length > 1 ? `Loading ${files.length} files…` : `Loading ${files[0].name} (${formatBytes(files[0].size)})…`;
    dropzone.classList.add("loading");
    // Let the indicator paint before parsing starts
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    try {
      await load();
    } catch (error) {
      logger.error("Could not open the file:", error);
      dropzone.classList.remove("loading");
      isLoading = false;
      onFailure(error);
    } finally {
      dropzone.classList.remove("loading");
      isLoading = false;
    }
  }

  const SUPPORTED_HINT =
    "Supported: video (MP4, WebM, MOV), images (PNG, JPG, WebP, AVIF, HEIC) and audio (MP3, WAV, M4A, FLAC, OGG).";

  class UnsupportedFileError extends Error {}

  function loadFailureMessage(files: File[], error: unknown) {
    const name = files.length === 1 ? `“${files[0].name}”` : "These files";
    if (error instanceof UnsupportedFileError) return `${name} isn't a media file this app can open. ${SUPPORTED_HINT}`;
    const detail = error instanceof Error && error.message ? ` (${error.message})` : "";
    return `Couldn't open ${name}${detail}. The file may be damaged, or it uses a format or codec this browser can't decode. ${SUPPORTED_HINT}`;
  }

  function showLoadError(message: string) {
    goHome();
    loadError.textContent = message;
    loadError.hidden = false;
  }

  // --- Drag & Drop Operations ---
  // Choose files; a click on the card's empty space does the same (its buttons handle their own clicks)
  root.getElementById("choose-files")!.addEventListener("click", () => {
    if (!isLoading) void chooseFiles();
  });
  dropzone.addEventListener("click", (e) => {
    if (!isLoading && !(e.target as Element).closest("button, input, a")) void chooseFiles();
  });

  /** With autosave on desktop Chrome / Edge, files are picked with a link back to them, so a backup needn't copy them. */
  async function chooseFiles() {
    if (projectAutosave) {
      try {
        const files = await pickLinkedFiles({ "video/*": [], "image/*": [".heic", ".heif"], "audio/*": [] }, "Media");
        if (files) void handleFiles(files);
        return;
      } catch {
        // Only the normal chooser works here
      }
    }
    videoFileInput.click();
  }

  ["dragenter", "dragover"].forEach((eventName) => {
    dropzone.addEventListener(
      eventName,
      (e) => {
        e.preventDefault();
        if (!isLoading) dropzone.classList.add("dragging");
      },
      false,
    );
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropzone.addEventListener(
      eventName,
      (e) => {
        e.preventDefault();
        dropzone.classList.remove("dragging");
      },
      false,
    );
  });

  dropzone.addEventListener("drop", (e) => {
    if (isLoading) return;
    // A dropped folder opens in the folder browser. Read the items now: they're only available during the event.
    const items = Array.from(e.dataTransfer?.items ?? []).filter((item) => item.kind === "file");
    const folder = items.find((item) => item.webkitGetAsEntry?.()?.isDirectory);
    if (folder) {
      const getHandle = (folder as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> })
        .getAsFileSystemHandle;
      if (typeof getHandle !== "function") {
        showLoadError("This browser can't open a dropped folder. Drop the files themselves, or use desktop Chrome or Edge.");
        return;
      }
      void getHandle
        .call(folder)
        .then((handle) => {
          if (handle?.kind === "directory") folderWorkspace?.openFolder(handle as FileSystemDirectoryHandle);
        })
        .catch((error) => {
          logger.error("Could not open the dropped folder:", error);
          showLoadError("Couldn't open the dropped folder. Try Choose folder instead.");
        });
      return;
    }
    const files = e.dataTransfer ? takeDroppedFiles(e.dataTransfer) : [];
    if (files.length) handleFiles(files);
  });

  videoFileInput.addEventListener("change", () => {
    if (videoFileInput.files && videoFileInput.files.length > 0) {
      handleFiles(Array.from(videoFileInput.files));
    }
  });

  // Paste an image straight from the clipboard (e.g. a screenshot) anywhere on the page.
  window.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      handleFiles(files);
    }
  });

  // Multiple images/videos keep their batch entry point; videos can then be joined.
  function handleFiles(files: File[]) {
    if (isLoading || files.length === 0) return;
    return withLoadingIndicator(files, () => routeFiles(files));
  }

  async function routeFiles(files: File[]) {
    if (files.length <= 1) {
      await handleFileLoad(files[0]);
      return;
    }
    const images = files.filter((f) => detectMediaKind(f) === "image");
    const videos = files.filter((f) => detectMediaKind(f) === "video");
    const audios = files.filter((f) => detectMediaKind(f) === "audio");
    const disposeSingles = () => {
      videoTranscript.reset();
      imageWorkflow?.dispose();
      audioWorkflow?.dispose();
      if (currentSourceInput) {
        currentSourceInput.dispose();
        currentSourceInput = null;
      }
    };

    if (videos.length >= 2) {
      setWorkspaceMode("vbatch");
      disposeSingles();
      videoBatchWorkflow?.start(videos);
      revealLoadedSection();
      if (videos.length < files.length) {
        logger.warn(`Video batch: ${files.length - videos.length} non-video file(s) were ignored.`);
      }
    } else if (images.length >= 2) {
      setWorkspaceMode("batch");
      disposeSingles();
      imageBatchWorkflow?.start(images);
      revealLoadedSection();
      if (images.length < files.length) {
        logger.warn(`Image batch: ${files.length - images.length} non-image file(s) were ignored.`);
      }
    } else if (audios.length >= 2) {
      setWorkspaceMode("abatch");
      disposeSingles();
      audioBatchWorkflow?.start(audios);
      revealLoadedSection();
      if (audios.length < files.length) {
        logger.warn(`Audio batch: ${files.length - audios.length} non-audio file(s) were ignored.`);
      }
    } else {
      // Not a multi-file batch of one type — just load the first file
      await handleFileLoad(files[0]);
    }
  }

  function detectMediaKind(file: File): MediaKind | null {
    if (file.type.startsWith("video/")) return "video";
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("audio/")) return "audio";
    const lower = file.name.toLowerCase();
    if ([".mp4", ".mov", ".webm", ".mkv", ".avi"].some((ext) => lower.endsWith(ext))) return "video";
    if ([".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".gif", ".heic", ".heif"].some((ext) => lower.endsWith(ext)))
      return "image";
    if ([".mp3", ".wav", ".m4a", ".flac", ".ogg", ".opus", ".aac", ".weba"].some((ext) => lower.endsWith(ext)))
      return "audio";
    return null;
  }

  /** Shows one workspace, leaving every workspace's state alone. */
  function showWorkspace(kind: MediaKind) {
    videoWorkspace.style.display = kind === "video" ? "grid" : "none";
    imageWorkspace.style.display = kind === "image" ? "grid" : "none";
    audioWorkspace.style.display = kind === "audio" ? "grid" : "none";
    batchWorkspace.style.display = kind === "batch" ? "block" : "none";
    videoBatchWorkspace.style.display = kind === "vbatch" ? "block" : "none";
    audioBatchWorkspace.style.display = kind === "abatch" ? "block" : "none";
    timelineWorkspace.style.display = kind === "timeline" ? "block" : "none";
    if (kind !== "timeline") timelineWorkflow?.pause();
    organizerWorkspace.style.display = kind === "organizer" ? "block" : "none";
    // Shows the organizer, or docks its folder panel into this workspace while a file from it is open
    folderWorkspace?.onWorkspaceChange(kind);
    backToClips.hidden = kind !== "video" || !joinedFile;
  }

  /** Switches workspaces and unloads the others. `keepClips` keeps the timeline loaded for Back to timeline. */
  function setWorkspaceMode(kind: MediaKind, keepClips = false) {
    if (!keepClips) {
      joinedFile = null;
      projectAutosave?.close();
    }
    if (kind !== "video") {
      videoTranscript.reset();
      previewVideo.pause();
      outputVideo.pause();
      audioMixAbort?.abort();
      addedAudioPanel?.reset();
    }
    showWorkspace(kind);
    progressSection.style.display = "none";
    resultSection.style.display = "none";
    outputPlaceholder.style.display = "";
    imageResultSection.style.display = "none";
    imageWorkflow?.setActive(kind === "image");
    audioWorkflow?.setActive(kind === "audio");
    if (kind !== "batch") imageBatchWorkflow?.dispose();
    if (kind !== "vbatch") videoBatchWorkflow?.dispose();
    if (kind !== "abatch") audioBatchWorkflow?.dispose();
    if (kind !== "timeline" && !keepClips) timelineWorkflow?.dispose();
  }

  async function handleFileLoad(file: File) {
    const kind = detectMediaKind(file);
    if (!kind) throw new UnsupportedFileError(file.name);
    if (currentSourceInput && kind !== "video") {
      currentSourceInput.dispose();
      currentSourceInput = null;
    }
    if (kind === "video") {
      await handleVideoLoad(file);
    } else if (kind === "image") {
      setWorkspaceMode("image");
      audioWorkflow?.dispose();
      await imageWorkflow?.load(file);
    } else {
      setWorkspaceMode("audio");
      imageWorkflow?.dispose();
      await audioWorkflow?.load(file);
    }
  }

  // --- Loaded Video Processing & Attributes Checking ---
  async function handleVideoLoad(file: File) {
    // A joined timeline stays the project that is backed up, not the video made from it
    const fromTimeline = file === joinedFile;
    if (!fromTimeline) projectAutosave?.close();
    // A joined video already has its clips behind it (Back to timeline)
    root.getElementById("trim-start")!.hidden = fromTimeline;
    root.getElementById("trim-from-timeline")!.hidden = !fromTimeline;
    videoTranscript.reset();
    audioMixAbort?.abort();
    addedAudioPanel?.reset();
    currentFile = file;
    setWorkspaceMode("video", file === joinedFile);
    logger.log(`Loading video file: "${file.name}" (${formatBytes(file.size)})`);
    imageWorkflow?.dispose();
    audioWorkflow?.dispose();

    // Reset Result Section
    resultSection.style.display = "none";
    if (outputVideo.src) URL.revokeObjectURL(outputVideo.src);
    outputVideo.src = "";

    // Setup preview URL
    const fileUrl = URL.createObjectURL(file);
    previewVideo.src = fileUrl;
    previewVideo.removeAttribute("poster");

    // Render original static descriptors
    metaName.textContent = file.name;
    metaSize.textContent = formatBytes(file.size);

    try {
      // Instantiate MediaBunny source file input
      if (currentSourceInput) {
        currentSourceInput.dispose();
      }

      currentSourceInput = new Input({
        formats: ALL_FORMATS,
        source: new BlobSource(file),
      });

      const isReadable = await currentSourceInput.canRead();
      if (!isReadable) {
        logger.warn("Input format is unrecognized by MediaBunny. Transcoding might fail depending on engine codecs.");
      }

      const format = await currentSourceInput.getFormat();
      logger.log(`Detected Container Format: ${format.name} (MimeType: ${format.mimeType})`);

      // Fetch tracks information
      const videoTracks = await currentSourceInput.getVideoTracks();
      const audioTracks = await currentSourceInput.getAudioTracks();

      logger.log(`Detected: ${videoTracks.length} video track(s) and ${audioTracks.length} audio track(s).`);

      // Fetch primary video track parameters
      const primaryVideo = await currentSourceInput.getPrimaryVideoTrack();
      if (primaryVideo) {
        sourceVideoWidth = await primaryVideo.getDisplayWidth();
        sourceVideoHeight = await primaryVideo.getDisplayHeight();
        const codec = await primaryVideo.getCodec();
        const codedWidth = await primaryVideo.getCodedWidth();
        const codedHeight = await primaryVideo.getCodedHeight();
        const rotation = await primaryVideo.getRotation();

        // Some files (e.g. screen captures made under display scaling) declare a
        // container size that differs from the encoded stream. Mediabunny crops
        // the decoded frames, so the crop editor must use the decoded size.
        const metadataWidth = sourceVideoWidth;
        const metadataHeight = sourceVideoHeight;
        sourceSizeMismatch = false;
        try {
          const firstSample = await new VideoSampleSink(primaryVideo).getSample(
            await primaryVideo.getFirstTimestamp(),
          );
          if (firstSample) {
            if (firstSample.displayWidth !== metadataWidth || firstSample.displayHeight !== metadataHeight) {
              sourceVideoWidth = firstSample.displayWidth;
              sourceVideoHeight = firstSample.displayHeight;
              sourceSizeMismatch = true;
              logger.warn(
                `Container declares ${metadataWidth}x${metadataHeight} but frames decode at ${sourceVideoWidth}x${sourceVideoHeight}. Using the decoded size.`,
              );
            }
            // iOS often won't load <video> data until Play, leaving the player blank.
            // This frame was decoded with WebCodecs, so use it as the poster
            // instead of waiting on the element.
            try {
              const scale = Math.min(1, 1280 / Math.max(firstSample.displayWidth, firstSample.displayHeight));
              const pw = Math.max(1, Math.round(firstSample.displayWidth * scale));
              const ph = Math.max(1, Math.round(firstSample.displayHeight * scale));
              const posterCanvas = document.createElement("canvas");
              posterCanvas.width = pw;
              posterCanvas.height = ph;
              firstSample.draw(posterCanvas.getContext("2d")!, 0, 0, pw, ph);
              previewVideo.poster = posterCanvas.toDataURL("image/jpeg", 0.85);
            } catch (err) {
              logger.warn("Could not draw the first frame as a poster:", err);
            }
            firstSample.close();
          }
        } catch (err) {
          logger.warn("Could not decode a frame to verify video dimensions:", err);
        }

        sourceVideoDuration = await currentSourceInput.computeDuration();

        metaDuration.textContent = formatDuration(sourceVideoDuration);
        metaResolution.textContent = sourceSizeMismatch
          ? `${sourceVideoWidth}x${sourceVideoHeight} (container says ${metadataWidth}x${metadataHeight})`
          : `${sourceVideoWidth}x${sourceVideoHeight}`;
        metaAspect.textContent = `${(sourceVideoWidth / sourceVideoHeight).toFixed(2)}:1`;
        metaVcodec.textContent = String(codec).toUpperCase();

        // Retrieve packet stats for estimating native video framerate (FPS)
        try {
          // computePacketStats(300) retrieves up to 300 packets/frames to estimate FPS/bitrate quickly
          const stats = await primaryVideo.computePacketStats(300);
          if (stats && stats.averagePacketRate) {
            sourceFps = stats.averagePacketRate;
            metaFps.textContent = `${stats.averagePacketRate.toFixed(2)} fps`;
            logger.log(`Computed original FPS estimate: ${stats.averagePacketRate} fps from prefix stats.`);
          } else {
            metaFps.textContent = "Unknown";
          }
        } catch (err) {
          logger.warn("Could not compute primary video packet stats for FPS metadata:", err);
          metaFps.textContent = "Unknown";
        }

        sourceHasAudio = audioTracks.length > 0;
        metaAtrack.textContent = audioTracks.length > 0 ? `${audioTracks.length} track(s)` : "Muted / None";

        logger.log(
          `Video details: ${codedWidth}x${codedHeight} coded dimensions, display size ${sourceVideoWidth}x${sourceVideoHeight}, natural rotation: ${rotation}°`,
        );

        // Initialize resizer defaults
        resizeWidth.value = String(sourceVideoWidth);
        resizeHeight.value = String(sourceVideoHeight);
        lastResizeBase = { w: sourceVideoWidth, h: sourceVideoHeight };
        resizeWidth.max = String(sourceVideoWidth * 2);
        resizeHeight.max = String(sourceVideoHeight * 2);

        keptParts.reset(sourceVideoDuration);

        // Reset spatial crop to the full new frame
        cropFollow.reset();
        resetVideoCropToFull();
      } else {
        logger.warn("No video track detected inside this clip! Options might behave differently.");
        metaResolution.textContent = "Audio Only";
        metaAspect.textContent = "-";
        metaVcodec.textContent = "-";
      }

      // Try fetching metadata tags
      videoPrivacyFindings = null;
      showVideoPrivacy();
      try {
        const tags = await currentSourceInput.getMetadataTags();
        videoPrivacyFindings = findingsFromTags(tags);
        showVideoPrivacy();
        const cleanTags: Record<string, any> = {};

        for (const [key, val] of Object.entries(tags)) {
          // Drop heavy binary attachments to display clean text keys
          if (val instanceof Uint8Array) {
            cleanTags[key] = `[Binary Array: ${formatBytes(val.length)}]`;
          } else if (Array.isArray(val)) {
            cleanTags[key] = `[Array of ${val.length} entries]`;
          } else {
            cleanTags[key] = val;
          }
        }

        const tagString =
          Object.keys(cleanTags).length > 0
            ? JSON.stringify(cleanTags, null, 2)
            : "No tags parsed from metadata container.";

        metaTags.textContent = tagString;
      } catch {
        metaTags.textContent = "Unabled to parse metadata block tags.";
        videoPrivacyFindings = [];
        showVideoPrivacy();
      }

      // Reveal controls block
      revealLoadedSection();
      gifPanel.onVideoLoaded();
      framePanel.onVideoLoaded();
      scenePanel.reset();
      transcriptEdit.reset();
      captionPanel.onVideoLoaded();
      // A new source rate may suit a different RIFE preset the next time it's enabled
      if (!enableRife.checked) delete enableRife.dataset.touched;
      updateRifeUI();
      updateSizeEstimate();
      if (projectAutosave && currentFile === file) {
        if (!fromTimeline && sourceVideoDuration) projectAutosave.track(editorAutosaveSource(keptParts, trimBackup, file, sourceVideoDuration));
        else trimBackup.textContent = fromTimeline ? "Your timeline is backed up on this device, but changes made here aren't." : "";
      }
    } catch (error: any) {
      logger.error("An error occurred during video analysis profiling: ", error);
      throw error;
    }
  }

  // --- What Scene Detection or Edit by Transcript kept of this video ---
  const keptParts = createKeptParts({
    root,
    media: previewVideo,
    onChange: () => {
      addedAudioPanel?.invalidateTimeline();
      updateSizeEstimate();
      projectAutosave?.changed();
    },
  });

  // On touch devices the video download goes through the share sheet instead,
  // so "Save Video" can put it in the phone's photo roll. Desktop keeps the plain download.
  downloadAnchor.addEventListener("click", (e) => {
    const exp = lastVideoExport;
    if (!exp || !window.matchMedia("(pointer: coarse)").matches || !navigator.share) return;
    const file = new File([exp.blob], exp.name, { type: exp.blob.type });
    if (!navigator.canShare?.({ files: [file] })) return;
    e.preventDefault();
    navigator.share({ files: [file], title: exp.name }).catch((err: any) => {
      if (err?.name === "AbortError") return; // user dismissed the sheet
      // Sharing failed for another reason: fall back to a regular download
      const a = document.createElement("a");
      a.href = downloadAnchor.href;
      a.download = exp.name;
      a.click();
    });
  });

  // --- Custom Compression Bitrate Handlers ---
  function updateCustomBitrateUI() {
    const on = useCustomBitrate.checked;
    // An explicit bitrate target overrides the subjective-quality slider
    outQuality.disabled = on;
    outQualityVal.style.opacity = on ? "0.4" : "";
    outQualityRate.style.opacity = on ? "0.4" : "";
  }
  useCustomBitrate.addEventListener("change", () => {
    updateCustomBitrateUI();
    updateSizeEstimate();
  });
  updateCustomBitrateUI();

  customBitrate.addEventListener("input", () => {
    const rateBps = parseInt(customBitrate.value);
    if (!isNaN(rateBps) && rateBps > 0) {
      const mbps = rateBps / 1000000;
      customBitrateMbpsLabel.textContent = `${mbps.toFixed(2)} Mbps`;
    } else {
      customBitrateMbpsLabel.textContent = "- Mbps";
    }
  });

  // --- Speed / Time-lapse ---
  /** The active speed factor, or null when speed change is off (or 1×). RIFE's speed wins when it's on. */
  function getSpeed(): number | null {
    if (enableRife.checked) {
      const v = parseFloat(rifeSpeed.value);
      return v > 0 && v !== 1 ? v : null;
    }
    if (!enableSpeed.checked) return null;
    const v = speedFactor.value === "custom" ? parseFloat(speedCustom.value) : parseFloat(speedFactor.value);
    return v > 0 && v !== 1 ? v : null;
  }

  /** Output frame rate for a speed change: RIFE's or the resample target if on, else the source rate. */
  function speedOutputFps() {
    if (enableRife.checked) return rifeOutputFps();
    if (enableFps.checked) {
      const tf = parseInt(targetFps.value);
      if (tf > 0) return tf;
    }
    return Math.min(60, Math.round(sourceFps) || 30);
  }

  function updateSpeedUI() {
    speedCustomWrap.style.display = speedFactor.value === "custom" ? "" : "none";
    // The time-lapse does its own resampling, so the FPS resampling mode doesn't apply
    fpsModeWrap.style.display = getSpeed() ? "none" : "";
  }
  [enableSpeed, speedFactor, speedCustom].forEach((el) =>
    el.addEventListener(el === speedCustom ? "input" : "change", updateSpeedUI),
  );

  /** Audio handling for a speed change, from whichever panel controls timing. */
  function getSpeedAudioMode() {
    return (enableRife.checked ? rifeAudio.value : speedAudio.value) as AudioSpeedMode | "remove";
  }

  // --- AI Frame Interpolation (RIFE) ---
  // RIFE owns frame timing when on: a playback speed (1× = smoother, <1× = slow
  // motion) and an output frame rate, judged against the detected source rate.
  const formatFps = (fps: number) => `${Math.abs(fps - Math.round(fps)) < 0.01 ? Math.round(fps) : fps.toFixed(2)} fps`;

  function rifeOutputFps() {
    return rifeFps.value === "source" ? sourceFps || 30 : parseInt(rifeFps.value);
  }

  /** Pick the Smoother/Slow-motion defaults that make sense for this source. */
  function applyRifePreset(kind: "smooth" | "slowmo") {
    addedAudioPanel?.invalidateTimeline();
    const src = sourceFps || 30;
    if (kind === "smooth") {
      rifeSpeed.value = "1";
      rifeFps.value = src < 50 ? "60" : "120";
    } else {
      rifeSpeed.value = "0.5";
      rifeFps.value = "source";
    }
    updateRifeUI();
    updateSizeEstimate();
  }

  function updateRifeUI() {
    const on = enableRife.checked && !fastCopyTag.checked;
    // RIFE replaces the speed/frame-rate panel while it's on
    panelResample.style.display = on || fastCopyTag.checked ? "none" : "";
    updateSpeedUI();

    const src = sourceFps || 0;
    rifeSourceFps.textContent = src ? formatFps(src) : "unknown (assuming 30 fps)";
    const speed = parseFloat(rifeSpeed.value) || 1;
    rifePresetSmooth.setAttribute("aria-pressed", String(
      speed === 1 && rifeFps.value === ((src || 30) < 50 ? "60" : "120"),
    ));
    rifePresetSlowmo.setAttribute("aria-pressed", String(speed === 0.5 && rifeFps.value === "source"));
    rifeAudioWrap.style.display = speed !== 1 ? "" : "none";

    const outFps = rifeOutputFps();
    // Source frames per second of output time, after slowing down
    const effectiveSrcFps = (src || 30) * speed;
    const ratio = outFps / effectiveSrcFps;
    const newPerPair = Math.round(ratio) - 1;
    let text = `${formatFps(src || 30)} source → ${speed === 1 ? "same speed" : `${speed}× speed`} at ${formatFps(outFps)}: `;
    if (ratio <= 1.01) {
      text += "no in-between frames are needed — RIFE won't add anything. Lower the speed or raise the frame rate.";
      rifeSummary.classList.add("ui-callout--warn");
    } else {
      text +=
        Math.abs(ratio - Math.round(ratio)) < 0.05
          ? `RIFE adds ${newPerPair} new frame${newPerPair === 1 ? "" : "s"} between each source pair (${Math.round(ratio)}× frames).`
          : `RIFE synthesizes ~${(ratio - 1).toFixed(1)} new frames per source frame (${ratio.toFixed(2)}× frames).`;
      rifeSummary.classList.remove("ui-callout--warn");
    }
    if (sourceVideoDuration && speed !== 1) {
      text += ` Length ${formatDuration(sourceVideoDuration)} → ${formatDuration(sourceVideoDuration / speed)}.`;
    }
    rifeSummary.textContent = text;
  }

  enableRife.addEventListener("change", () => {
    // First time on: start from the preset that suits the source rate
    if (enableRife.checked && !enableRife.dataset.touched) {
      enableRife.dataset.touched = "1";
      applyRifePreset((sourceFps || 30) >= 50 ? "slowmo" : "smooth");
    }
    updateRifeUI();
  });
  [rifeSpeed, rifeFps].forEach((el) => el.addEventListener("change", updateRifeUI));
  rifePresetSmooth.addEventListener("click", () => applyRifePreset("smooth"));
  rifePresetSlowmo.addEventListener("click", () => applyRifePreset("slowmo"));

  // --- Sizing Aspect Ratio Computations ---
  // Resize operates on the cropped frame (Mediabunny crops before resizing), so
  // aspect math and defaults follow the crop region when crop is enabled — and
  // the AI-upscaled size when upscale is on (it runs between crop and resize).
  function resizeBaseSize() {
    const k = enableUpscale.checked ? OUTPUT_SCALE : 1;
    if (enableCropVideo.checked && videoCrop.width && videoCrop.height) {
      return { w: videoCrop.width * k, h: videoCrop.height * k };
    }
    return { w: sourceVideoWidth * k, h: sourceVideoHeight * k };
  }

  async function updateUpscaleUI() {
    syncResizeToBase();
    updateSizeEstimate();
    if (!enableUpscale.checked) return;
    const backend = await getUpscaleBackend();
    upscaleStatus.textContent =
      backend === "webgpu"
        ? "Every frame is upscaled on your GPU, so expect well below real time. " +
          "Applied after crop and before resize; the model downloads once and is cached."
        : "WebGPU isn't available in this browser, so every frame would be upscaled on the CPU — extremely slow.";
  }

  enableUpscale.addEventListener("change", updateUpscaleUI);

  // Encoders want even dimensions (Mediabunny also rounds resize sizes up to even)
  const roundEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);

  function calculateAspectHeight(widthVal: number) {
    const { w, h } = resizeBaseSize();
    if (!w || !h) return widthVal;
    return roundEven(widthVal / (w / h));
  }

  function calculateAspectWidth(heightVal: number) {
    const { w, h } = resizeBaseSize();
    if (!w || !h) return heightVal;
    return roundEven(heightVal * (w / h));
  }

  // Keep resize inputs in step with the crop: untouched defaults track the crop
  // size; a custom width keeps its value and re-derives height if aspect-locked.
  let lastResizeBase = { w: 0, h: 0 };
  function syncResizeToBase() {
    const base = resizeBaseSize();
    const rw = parseInt(resizeWidth.value);
    const rh = parseInt(resizeHeight.value);
    if (!rw || !rh || (rw === lastResizeBase.w && rh === lastResizeBase.h)) {
      resizeWidth.value = String(base.w);
      resizeHeight.value = String(base.h);
    } else if (preserveAspect.checked) {
      resizeHeight.value = String(calculateAspectHeight(rw));
    }
    lastResizeBase = base;
  }

  resizeWidth.addEventListener("input", () => {
    if (preserveAspect.checked && resizeWidth.value) {
      const w = parseInt(resizeWidth.value);
      if (w > 0) {
        resizeHeight.value = String(calculateAspectHeight(w));
      }
    }
  });

  resizeHeight.addEventListener("input", () => {
    if (preserveAspect.checked && resizeHeight.value) {
      const h = parseInt(resizeHeight.value);
      if (h > 0) {
        resizeWidth.value = String(calculateAspectWidth(h));
      }
    }
  });

  resizePreset.addEventListener("change", () => {
    const preset = resizePreset.value;
    if (preset === "custom") {
      resizeWidth.disabled = false;
      resizeHeight.disabled = false;
      return;
    }

    // Pre-calculate based on aspect locks
    if (preset.startsWith("square")) {
      const dim = preset === "square-1080" ? 1080 : 720;
      resizeWidth.value = String(dim);
      resizeHeight.value = String(dim);
      preserveAspect.checked = false;
    } else {
      // Width-bounded preserves aspect ratio
      const targetWidth = parseInt(preset);
      resizeWidth.value = String(targetWidth);
      resizeHeight.value = String(calculateAspectHeight(targetWidth));
      preserveAspect.checked = true;
    }
  });

  preserveAspect.addEventListener("change", () => {
    if (preserveAspect.checked && resizeWidth.value) {
      const w = parseInt(resizeWidth.value);
      if (w > 0) {
        resizeHeight.value = String(calculateAspectHeight(w));
      }
    }
  });

  // --- Spatial Crop (frame region) ---
  // Crop region in source (native) pixels. Mediabunny crops after rotation and
  // before resizing (ConversionVideoOptions.crop).
  // Target aspect while Social format "crop to fill" is on (set by the social panel)
  let socialFillAspect: number | null = null;
  const CROP_MIN = 8;
  let videoCrop = { x: 0, y: 0, width: 0, height: 0 };

  // Many video encoders reject or mangle odd frame dimensions, so crop sizes
  // are floored to even numbers (flooring keeps them inside the frame).
  const floorEven = (n: number) => Math.floor(n / 2) * 2;

  function clampVideoCrop(c: { x: number; y: number; width: number; height: number }) {
    const W = sourceVideoWidth;
    const H = sourceVideoHeight;
    const x = Math.max(0, Math.min(Math.round(c.x), Math.max(0, W - CROP_MIN)));
    const y = Math.max(0, Math.min(Math.round(c.y), Math.max(0, H - CROP_MIN)));
    const width = floorEven(Math.max(CROP_MIN, Math.min(Math.round(c.width), W - x)));
    const height = floorEven(Math.max(CROP_MIN, Math.min(Math.round(c.height), H - y)));
    return { x, y, width, height };
  }

  // Drag-to-crop box over the preview (shared with the image workspace)
  const videoCropEditor = createCropEditor({
    container: previewVideo.parentElement as HTMLElement,
    getSourceSize: () => ({ width: sourceVideoWidth, height: sourceVideoHeight }),
    getCrop: () => videoCrop,
    setCrop: (c) => setVideoCrop(c),
    onCommit: (moved) => (moved ? cropFollow.windowMoved() : cropFollow.windowResized()),
    getLoupeSource: () => (previewVideo.videoWidth ? previewVideo : null),
    minSize: CROP_MIN,
  });

  function setVideoCrop(c: { x: number; y: number; width: number; height: number }) {
    // Social "crop to fill" keeps the box at the target aspect
    if (socialFillAspect) c = lockRectAspect(c, socialFillAspect, { width: sourceVideoWidth, height: sourceVideoHeight });
    const before = videoCrop;
    videoCrop = clampVideoCrop(c);
    const resized = before.width !== videoCrop.width || before.height !== videoCrop.height;
    cropX.value = String(videoCrop.x);
    cropY.value = String(videoCrop.y);
    cropW.value = String(videoCrop.width);
    cropH.value = String(videoCrop.height);
    videoCropEditor.render();
    syncResizeToBase();
    updateSizeEstimate();
    if (resized && !videoCropEditor.isDragging()) cropFollow.windowResized();
  }

  // "Follow a person": drives the box's position; its size stays the user's
  const cropFollow = createFollowPanel(root, {
    getInput: () => currentSourceInput,
    media: previewVideo,
    getSpan: () => {
      const ranges = keptParts.getRanges();
      return ranges?.length
        ? { start: ranges[0].start, end: ranges[ranges.length - 1].end }
        : { start: 0, end: sourceVideoDuration };
    },
    getWindow: () =>
      enableCropVideo.checked && videoCrop.width && sourceVideoWidth
        ? {
            x: videoCrop.x / sourceVideoWidth,
            y: videoCrop.y / sourceVideoHeight,
            width: videoCrop.width / sourceVideoWidth,
            height: videoCrop.height / sourceVideoHeight,
          }
        : null,
    moveWindow: (x, y) => {
      if (videoCropEditor.isDragging()) return;
      videoCrop.x = Math.round(x * sourceVideoWidth);
      videoCrop.y = Math.round(y * sourceVideoHeight);
      cropX.value = String(videoCrop.x);
      cropY.value = String(videoCrop.y);
      videoCropEditor.render();
    },
    onActive: (active) => (cropX.disabled = cropY.disabled = active),
  });

  /** The moving crop for an export in source pixels, or null when the crop stays put. */
  async function getCropPath(onStatus: (message: string) => void, signal: AbortSignal): Promise<CropPath | null> {
    const path = await cropFollow.prepare(onStatus, signal);
    if (!path) return null;
    const [w, h] = [sourceVideoWidth, sourceVideoHeight];
    return (time) => {
      const { x, y } = path(time);
      return { x: x * w, y: y * h };
    };
  }

  function resetVideoCropToFull() {
    setVideoCrop({ x: 0, y: 0, width: sourceVideoWidth, height: sourceVideoHeight });
  }

  enableCropVideo.addEventListener("change", () => {
    const on = enableCropVideo.checked;
    if (on && (!videoCrop.width || !videoCrop.height)) resetVideoCropToFull();
    videoCropEditor.setVisible(on);
    if (on) cropFollow.windowResized();
    else cropFollow.stop();
    syncResizeToBase();
    updateSizeEstimate();
  });

  [cropX, cropY, cropW, cropH].forEach((el) => {
    el.addEventListener("input", () => {
      setVideoCrop({
        x: parseInt(cropX.value) || 0,
        y: parseInt(cropY.value) || 0,
        width: parseInt(cropW.value) || CROP_MIN,
        height: parseInt(cropH.value) || CROP_MIN,
      });
    });
  });

  cropFullBtn.addEventListener("click", () => resetVideoCropToFull());

  // --- Social format (fixed output size: crop to fill, or fit over a background) ---
  const videoSocial = createSocialPanel(root, "video", (social) => {
    const fillAspect = social?.mode === "fill" ? social.aspect : null;
    const aspectChanged = fillAspect !== socialFillAspect;
    socialFillAspect = fillAspect;
    // Social sets the output size itself, so the Resize panel steps aside
    enableResize.disabled = !!social;
    if (fillAspect && aspectChanged && sourceVideoWidth && sourceVideoHeight) {
      if (!enableCropVideo.checked) {
        enableCropVideo.checked = true;
        enableCropVideo.dispatchEvent(new Event("change"));
      }
      setVideoCrop(aspectCropRect(sourceVideoWidth, sourceVideoHeight, fillAspect));
    }
    updateSizeEstimate();
  });
  root.getElementById("video-social-follow")!.addEventListener("click", () => {
    if (!enableCropVideo.checked) {
      enableCropVideo.checked = true;
      enableCropVideo.dispatchEvent(new Event("change"));
    }
    const panel = root.getElementById("panel-crop") as HTMLDetailsElement;
    panel.open = true;
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    cropFollow.start();
  });
  cropSquareBtn.addEventListener("click", () => {
    const size = Math.min(sourceVideoWidth, sourceVideoHeight);
    setVideoCrop({
      x: Math.floor((sourceVideoWidth - size) / 2),
      y: Math.floor((sourceVideoHeight - size) / 2),
      width: size,
      height: size,
    });
  });


  // --- Output Format Codec Alignment ---
  outFormat.addEventListener("change", () => {
    populateVideoCodecs(outVcodec, outFormat.value);
  });

  // Compression slider value descriptor text + estimated bitrate
  function updateQualityLabels() {
    const val = parseInt(outQuality.value);
    outQualityVal.textContent = QUALITY_LABELS[val] || "Medium";
    if (outQualityRate) outQualityRate.textContent = QUALITY_RATE[val] || "";
    qualityHelp.textContent = QUALITY_DESC[val] || "";
  }
  outQuality.addEventListener("input", updateQualityLabels);
  updateQualityLabels();

  // --- Estimated output size ---
  // Rough estimate: (video + audio) bitrate × duration. Quality presets are
  // 1080p30 references scaled by the effective pixel count and frame rate, so
  // resize and frame-rate resampling move the number too. Trimming shortens the
  // duration. Explicit bitrate overrides use the entered value directly.
  const sizeEstimateEl = root.getElementById("size-estimate") as HTMLElement | null;

  function updateSizeEstimate() {
    if (!sizeEstimateEl) return;

    if (fastCopyTag.checked) {
      sizeEstimateEl.textContent = "≈ source size (stream copy, no re-encode)";
      return;
    }
    if (!sourceVideoDuration) {
      sizeEstimateEl.textContent = "—";
      return;
    }

    // Duration (trim-aware)
    let duration = sourceVideoDuration;
    const ranges = keptParts.getRanges();
    if (ranges) duration = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);

    // Effective dimensions: crop sets the frame size, resize (if on) overrides
    // the final output size; frame rate handled below.
    let w = sourceVideoWidth;
    let h = sourceVideoHeight;
    if (enableCropVideo.checked && videoCrop.width && videoCrop.height) {
      w = videoCrop.width;
      h = videoCrop.height;
    }
    if (enableUpscale.checked) {
      w *= OUTPUT_SCALE;
      h *= OUTPUT_SCALE;
    }
    const social = videoSocial.get();
    if (social) {
      w = social.target.width;
      h = social.target.height;
    } else if (enableResize.checked) {
      const rw = parseInt(resizeWidth.value);
      const rh = parseInt(resizeHeight.value);
      if (rw > 0) w = rw;
      if (rh > 0) h = rh;
    }
    let fps = sourceFps || 30;
    if (enableRife.checked) {
      fps = rifeOutputFps();
    } else if (enableFps.checked) {
      const tf = parseInt(targetFps.value);
      if (tf > 0) fps = tf;
    }
    const speed = getSpeed();
    if (speed) {
      duration /= speed;
      fps = speedOutputFps();
    }
    speedOutputLength.textContent = formatDuration(duration) + (speed ? ` at ${speed}×` : "");

    const videoBps = estimateVideoBitrate({
      quality: parseInt(outQuality.value),
      width: w,
      height: h,
      fps,
      customBitrate: useCustomBitrate.checked ? parseInt(customBitrate.value) || 0 : 0,
    });

    // Audio bitrate (bps)
    let audioBps = 0;
    if (addedAudioPanel?.isEnabled()) audioBps = 128_000;
    else if (audioModeTranscode.checked) audioBps = parseInt(audioBitrate.value) || 0;
    else if (audioModeCopy.checked && sourceHasAudio) audioBps = 128_000; // copy: assume ~128 kbps

    const bytes = estimateStreamBytes(duration, videoBps, audioBps);
    sizeEstimateEl.textContent = "≈ " + formatBytes(bytes);
  }

  // Any control change in the form re-estimates (all inputs live inside it).
  conversionForm.addEventListener("input", updateSizeEstimate);
  conversionForm.addEventListener("change", updateSizeEstimate);
  ["input", "change"].forEach((event) => conversionForm.addEventListener(event, (e) => {
    if (!(e.target instanceof Element) || !e.target.closest("#panel-video-audio")) addedAudioPanel?.invalidateTimeline();
  }));

  // Fast Copy (no re-encode) hides the resize / encoding panels, since those
  // can't apply to a stream copy. Audio stays available for keep/drop, but the
  // Transcode option is hidden (transcoding audio would re-encode it).
  function updateProcessingModeUI() {
    const on = fastCopyTag.checked;
    encodingPanels.forEach((p) => {
      if (p) p.style.display = on ? "none" : "";
    });

    if (audioTranscodeOption) audioTranscodeOption.style.display = on ? "none" : "";
    // Enhancing the voice re-encodes the audio, so it's unavailable for a stream copy
    const hasAddedAudio = addedAudioPanel?.isEnabled() ?? false;
    if (voiceEnhance.panel) voiceEnhance.panel.style.display = on || hasAddedAudio ? "none" : "";
    root.getElementById("panel-audio")!.style.display = hasAddedAudio ? "none" : "";
    conversionForm.querySelectorAll<HTMLElement>(".settings-group").forEach((group) => {
      const panels = Array.from(group.querySelectorAll<HTMLElement>(":scope > details"));
      group.style.display = panels.every((panel) => panel.style.display === "none") ? "none" : "";
    });
    if (on && audioModeTranscode.checked) {
      audioModeCopy.checked = true;
      audioTranscodeControls.style.display = "none";
    }
    updateRifeUI();
  }
  fastCopyTag.addEventListener("change", updateProcessingModeUI);
  updateProcessingModeUI();

  // --- Remove Background (AI): per-frame matting in the export, and a one-frame preview ---
  const videoBg = bindBgRemoveControls(root, "video", {
    warning: (fill) => transparencyProblem(fill, outFormat.value, outVcodec.value, enableUpscale.checked),
  });
  for (const control of [outFormat, outVcodec, enableUpscale]) control.addEventListener("change", () => videoBg.sync());
  const bgPreviewBtn = root.getElementById("video-bg-remove-preview-btn") as HTMLButtonElement;
  const bgPreview = root.getElementById("video-bg-remove-preview") as HTMLCanvasElement;
  bgPreviewBtn.addEventListener("click", async () => {
    const options = videoBg.getVideoOptions(true)!;
    if (!currentSourceInput || !previewVideo.videoWidth) {
      videoBg.setStatus("Load a video first.");
      return;
    }
    bgPreviewBtn.disabled = true;
    try {
      const region =
        enableCropVideo.checked && videoCrop.width && videoCrop.height
          ? { ...videoCrop }
          : { x: 0, y: 0, width: sourceVideoWidth, height: sourceVideoHeight };
      // The player may decode at another size than the source
      const sx = previewVideo.videoWidth / sourceVideoWidth;
      const sy = previewVideo.videoHeight / sourceVideoHeight;
      const frame = document.createElement("canvas");
      frame.width = Math.max(1, Math.round(region.width * sx));
      frame.height = Math.max(1, Math.round(region.height * sy));
      frame.getContext("2d")!.drawImage(previewVideo, region.x * sx, region.y * sy, region.width * sx, region.height * sy, 0, 0, frame.width, frame.height);
      const matter = await createBackgroundMatter(options.model, (message) => videoBg.setStatus(message));
      const started = performance.now();
      const result = await createFrameCompositor(matter, options).composite(frame, frame.width, frame.height);
      const ms = Math.round(performance.now() - started);
      bgPreview.width = result.width;
      bgPreview.height = result.height;
      const ctx = bgPreview.getContext("2d")!;
      ctx.clearRect(0, 0, result.width, result.height);
      ctx.drawImage(result, 0, 0);
      bgPreview.hidden = false;
      videoBg.setStatus(`Preview of the player's current frame (${matter.label}, ${ms} ms for this frame).`);
    } catch (error) {
      logger.error("Background preview failed:", error);
      videoBg.setStatus(`Preview failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      bgPreviewBtn.disabled = false;
    }
  });

  // Audio panel radio toggle triggers
  audioModeCopy.addEventListener("change", () => (audioTranscodeControls.style.display = "none"));
  audioModeMute.addEventListener("change", () => (audioTranscodeControls.style.display = "none"));
  audioModeTranscode.addEventListener("change", () => (audioTranscodeControls.style.display = "block"));

  // --- Video Transcoding Core Execution ---
  type VideoJobResult = { blob: Blob; data: Uint8Array; ext: string; ranges: TrimRange[] | null; index: number };

  /**
   * Shows finished exports: one file in the player with its download button, or
   * several sections as a ZIP download plus a row per section to play or save.
   */
  function showVideoResults(results: VideoJobResult[], sourceName: string, bySection: boolean) {
    lastVideoExport = showSectionExports({
      results: results.map((r) => ({ ...r, range: r.ranges?.[0] ?? null })),
      sourceName,
      bySection,
      anchor: downloadAnchor,
      anchorLabel: downloadAnchorLabel,
      singleLabel: "Download Processed Video",
      sizeTag: outputSizeTag,
      list: sectionResults,
      player: outputVideo,
      urls: resultUrls,
    }); // a ZIP isn't for the share sheet
    const total = results.reduce((sum, r) => sum + r.blob.size, 0);
    logger.log(`🎉 Transcoding successfully finished! ${results.length > 1 ? `${results.length} files, ` : ""}Outfile Size: ${formatBytes(total)}.`);
    resultSection.style.display = "block";
    resultSection.scrollIntoView({ behavior: "smooth" });
  }

  conversionForm.addEventListener("submit", (e) => {
    e.preventDefault();
    void runVideoExport();
  });

  let videoExportRunning = false;

  /**
   * Runs the video export with every setting. With "Export each part as its own
   * file" on, the edit becomes one file per kept part.
   */
  async function runVideoExport() {
    if (!currentFile || !currentSourceInput) {
      alert("Please load a source media file before executing transcription.");
      return;
    }
    if (videoExportRunning) return;
    if (addedAudioPanel?.isLoading()) {
      alert("Finish audio loading or narration recording before exporting.");
      return;
    }
    const hasAddedAudio = addedAudioPanel?.isEnabled() ?? false;
    const sourceFile = currentFile;
    const sourceInput = currentSourceInput;
    videoExportRunning = true;
    audioMixAbort = new AbortController();
    const mixSignal = audioMixAbort.signal;
    let composedOutput = null as Output | null;
    addedAudioPanel?.setExporting(true);

    // Reset custom interpolation state variables
    resetInterpolationState();

    // Visual UI states shifts
    convertBtn.style.display = "none";
    cancelBtn.style.display = "";
    progressSection.style.display = "block";
    resultSection.style.display = "none";
    outputPlaceholder.style.display = "none";

    // Progress presets initialization
    progressTitle.textContent = "Initializing conversion pipeline...";
    progressPercentage.textContent = "";
    uiProgressStart(progressSection, conversionProgress);
    progressTimeProcessed.textContent = "Processed Time: 0s / 0s";

    const startTime = performance.now();

    try {
      const allRanges = keptParts.getRanges();
      const jobs: { ranges: TrimRange[] | null; index: number }[] =
        keptParts.isSeparate() && allRanges
          ? allRanges.map((range, index) => ({ ranges: [range], index }))
          : [{ ranges: allRanges, index: -1 }];

      // Added audio is mixed once over the whole edited timeline; a section takes its slice of it
      let fullMix: { buffer: AudioBuffer; clipped: boolean } | null = null;
      if (hasAddedAudio && addedAudioPanel) {
        fullMix = await addedAudioPanel.prepare(mixSignal, (text) => (progressTitle.textContent = text));
        mixSignal.throwIfAborted();
        if (fullMix.clipped) logger.warn("The audio mix clips. Lower the original or added audio volume.");
      }
      // A crop that follows a person: worked out once for the whole edit
      const cropPath =
        fastCopyTag.checked || !enableCropVideo.checked
          ? null
          : await getCropPath((message) => (progressTitle.textContent = message), mixSignal);
      if (cropPath && parseInt(rotateCorrection.value) !== 0) {
        throw new Error("Follow a person can't be combined with Rotation Correction. Export the rotated video first, then crop that file.");
      }
      const mixSpeed = fastCopyTag.checked ? 1 : getSpeed() ?? 1;

      const results: VideoJobResult[] = [];
      for (let k = 0; k < jobs.length; k++) {
        const { ranges, index } = jobs[k];
        if (jobs.length > 1) logger.log(`✂️ Exporting part ${k + 1} of ${jobs.length}.`);
        let mixBuffer: AudioBuffer | null = null;
        if (fullMix) {
          mixBuffer =
            ranges === allRanges
              ? fullMix.buffer
              : sliceAudioBuffer(
                  fullMix.buffer,
                  editedTimeAt(allRanges ?? [], ranges![0].start) / mixSpeed,
                  (ranges![0].end - ranges![0].start) / mixSpeed,
                );
        }
        const label = jobs.length > 1 ? `Part ${k + 1} of ${jobs.length}: ` : "";
        results.push({ ...(await convertVideoJob(ranges, mixBuffer, label, k, jobs.length, cropPath)), index });
        mixSignal.throwIfAborted();
      }

      // 5. Package output and reveal details
      showVideoResults(results, sourceFile.name, results.length > 1);
    } catch (error: any) {
      if (mixSignal.aborted || error.name === "AbortError" || error.name === "ConversionCanceledError" || error.message?.includes("canceled")) {
        logger.warn("Transcoding canceled by the operator.");
      } else {
        logger.error("Transcoder failure: ", error);
        alert(`Conversion failure: ${error.message || error}`);
      }
    } finally {
      if (composedOutput && composedOutput.state !== "finalized" && composedOutput.state !== "canceled") {
        if (currentActiveConversion) await currentActiveConversion.cancel();
        await composedOutput.cancel();
      }
      audioMixAbort = null;
      addedAudioPanel?.setExporting(false);
      // Clear custom interpolation state reference buffers to avoid memory leaks
      resetInterpolationState();

      // Reset visual layouts back
      convertBtn.style.display = "";
      cancelBtn.style.display = "none";
      progressSection.style.display = "none";
      uiProgressEnd(progressSection);
      // Restore the placeholder if no result was produced (cancel/error)
      if (resultSection.style.display === "none") outputPlaceholder.style.display = "";
      currentActiveConversion = null;
      videoExportRunning = false;
    }

    /** Builds and runs one conversion over `ranges` (null = the whole video) with every setting. */
    async function convertVideoJob(
      ranges: TrimRange[] | null,
      mixBuffer: AudioBuffer | null,
      label: string,
      jobIndex: number,
      jobCount: number,
      cropPath: CropPath | null,
    ): Promise<Omit<VideoJobResult, "index">> {
      resetInterpolationState();
      // 1. Prepare target containers and formats
      const isMp4 = outFormat.value === "mp4";
      const outputFormat = isMp4 ? new Mp4OutputFormat() : new WebMOutputFormat();
      const outputTarget = new BufferTarget();

      const output = new Output({
        format: outputFormat,
        target: outputTarget,
      });

      // 2. Setup Video Settings
      const videoConfig: ConversionVideoOptions = {};
      // Crop done by our canvas hook (src/cropProcess.ts) on phones and when it moves, else null.
      // The hook runs after Mediabunny's resize, so any resizing then happens in a later hook too.
      let hookCrop: CropFrameRect | null = null;
      const wantsFastCopy = fastCopyTag.checked;
      const wantsUpscale = !wantsFastCopy && enableUpscale.checked;
      const social = wantsFastCopy ? null : videoSocial.get();
      // With AI upscale, resizing happens after it (in the process hook), not in Mediabunny
      let upscaleResize: UpscaleResizeTarget | null = null;
      let hookResize: UpscaleResizeTarget | null = null;

      if (wantsFastCopy) {
        logger.log("⚡ Fast Copy trim mode enabled. Omitting size / quality alterations.");
        videoConfig.forceTranscode = false;
      } else {
        // General Transcoding path parameters matching
        videoConfig.forceTranscode = true;
        videoConfig.codec = outVcodec.value as VideoCodec;

        if (useCustomBitrate.checked) {
          const rateBps = parseInt(customBitrate.value);
          if (!isNaN(rateBps) && rateBps > 1000) {
            videoConfig.bitrate = rateBps;
            logger.log(`Using custom target video bitrate: ${(rateBps / 1000000).toFixed(2)} Mbps (${rateBps} bps)`);
          } else {
            videoConfig.bitrate = QUALITY_MEDIUM;
            logger.log("Custom bitrate was invalid. Defaulting to Medium Preset Quality.");
          }
        } else {
          const qualLevel = parseInt(outQuality.value);
          videoConfig.bitrate = QUALITY_MAP[qualLevel] || QUALITY_MEDIUM;
          logger.log(`Using video quality preset level: ${qualLevel} (${QUALITY_LABELS[qualLevel] || "Medium"})`);
        }

        if (enableCropVideo.checked) {
          if (cropPath || window.matchMedia("(pointer: coarse)").matches) {
            // Mediabunny's crop can't move, and is wrong on iOS
            hookCrop = { x: videoCrop.x, y: videoCrop.y, width: videoCrop.width, height: videoCrop.height };
          } else {
            videoConfig.crop = {
              left: videoCrop.x,
              top: videoCrop.y,
              width: videoCrop.width,
              height: videoCrop.height,
            };
          }
          logger.log(
            `Cropping frame to ${videoCrop.width}x${videoCrop.height} ${cropPath ? "following a person" : `at (${videoCrop.x}, ${videoCrop.y})${hookCrop ? " via canvas (touch device)" : ""}`}.`,
          );
        } else if (
          !enableResize.checked &&
          (sourceSizeMismatch || sourceVideoWidth % 2 || sourceVideoHeight % 2)
        ) {
          // An explicit full-frame crop pins the output to the real decoded size
          // (not a mismatched container size) and trims an odd last row/column.
          videoConfig.crop = {
            left: 0,
            top: 0,
            width: floorEven(sourceVideoWidth),
            height: floorEven(sourceVideoHeight),
          };
          logger.log(
            `Pinning output to ${videoConfig.crop.width}x${videoConfig.crop.height} (decoded ${sourceVideoWidth}x${sourceVideoHeight}).`,
          );
        }

        if (social?.mode === "fill") {
          // Crop box is already at the target aspect; cover-fit absorbs even-size rounding
          const { width, height } = social.target;
          if (wantsUpscale) upscaleResize = { width, height, fit: "cover" };
          // With a crop hook, the letterbox hook below does the sizing
          else if (!hookCrop) Object.assign(videoConfig, { width, height, fit: "cover" as const });
          logger.log(`📱 Social format: ${social.preset.label}, crop to fill ${width}x${height}.`);
        } else if (social) {
          // "fit": sized by the letterbox hook below
        } else if (enableResize.checked && wantsUpscale) {
          const rw = parseInt(resizeWidth.value);
          const rh = parseInt(resizeHeight.value);
          if (rw > 0 || rh > 0) {
            upscaleResize = {
              width: roundEven(rw > 0 ? rw : calculateAspectWidth(rh)),
              height: roundEven(rh > 0 ? rh : calculateAspectHeight(rw)),
              fit: resizeFit.value as "fill" | "contain" | "cover",
            };
            logger.log(
              `Resizing upscaled frames to ${upscaleResize.width}x${upscaleResize.height} (${upscaleResize.fit})`,
            );
          }
        } else if (enableResize.checked && hookCrop) {
          const rw = parseInt(resizeWidth.value);
          const rh = parseInt(resizeHeight.value);
          if (rw > 0 || rh > 0) {
            hookResize = {
              width: roundEven(rw > 0 ? rw : calculateAspectWidth(rh)),
              height: roundEven(rh > 0 ? rh : calculateAspectHeight(rw)),
              fit: resizeFit.value as "fill" | "contain" | "cover",
            };
            logger.log(`Resizing cropped frames to ${hookResize.width}x${hookResize.height} (${hookResize.fit})`);
          }
        } else if (enableResize.checked) {
          if (resizeWidth.value) videoConfig.width = roundEven(parseInt(resizeWidth.value));
          if (resizeHeight.value) videoConfig.height = roundEven(parseInt(resizeHeight.value));
          videoConfig.fit = resizeFit.value as "fill" | "contain" | "cover";
          logger.log(`Setting resize dimensions: ${videoConfig.width}x${videoConfig.height} (${videoConfig.fit})`);
        }

        // RIFE and speed change / time-lapse retime and resample frames themselves,
        // so they replace the frame-rate resampling modes below.
        const speed = getSpeed();
        if (enableRife.checked) {
          const outFps = rifeOutputFps();
          const interp = await createFrameInterpolator((message) => {
            progressTitle.textContent = message;
          });
          const interpolation = createInterpolationProcess(interp, outFps, speed ?? 1);
          releaseInterpolation = interpolation.release;
          videoConfig.process = interpolation.process;
          logger.log(
            `✨ ${interp.label} frame interpolation: ${formatFps(sourceFps || 30)} source → ` +
              `${speed ?? 1}× speed at ${formatFps(outFps)}.`,
          );
        } else if (speed) {
          const outFps = speedOutputFps();
          const frames = speedFrames.value as TimelapseFrameMode;
          videoConfig.process = createTimelapseProcess(speed, outFps, frames);
          logger.log(`Time-lapse: ${speed}× speed at ${outFps} FPS (${frames} frames).`);
        } else if (enableFps.checked) {
          // Handle custom target frame rate and resampling mode
          const fpsVal = parseInt(targetFps.value);
          if (!isNaN(fpsVal) && fpsVal > 0) {
            const mode = fpsMode.value;
            if (mode === "blend") {
              // Bidirectional blending mode is handled by a custom 'process' hook
              // Note: Since we manipulate the frame list and timestamps manually, we do NOT set 'videoConfig.frameRate'.
              // Setting 'videoConfig.frameRate' triggers MediaBunny's interior frame repeater.
              const frameInterval = 1 / fpsVal;
              logger.log(`Setting up hardware-accelerated Bidirectional Frame Blending at ${fpsVal} FPS.`);

              videoConfig.process = async (sample: any) => {
                const width = sample.codedWidth;
                const height = sample.codedHeight;

                if (intState.isFirstFrame) {
                  intState.isFirstFrame = false;
                  intState.nextOutputTimestamp = sample.timestamp;
                  intState.lastSample = sample.clone();

                  intState.blendCanvas = document.createElement("canvas");
                  intState.blendCanvas.width = width;
                  intState.blendCanvas.height = height;
                  intState.blendCtx = intState.blendCanvas.getContext("2d")!;

                  // Emit precise first frame clone mapped to the target timeline
                  const firstOut = sample.clone();
                  firstOut.setTimestamp(intState.nextOutputTimestamp);
                  firstOut.setDuration(frameInterval);
                  intState.nextOutputTimestamp += frameInterval;
                  return [firstOut];
                }

                const F_t = intState.lastSample!;
                const F_tPlus1 = sample;

                const T_t = F_t.timestamp;
                const T_tPlus1 = F_tPlus1.timestamp;
                const stepDuration = T_tPlus1 - T_t;

                const results: any[] = [];

                // Generate blended frames covering the step interval [T_t, T_tPlus1]
                while (intState.nextOutputTimestamp <= T_tPlus1) {
                  const t_out = intState.nextOutputTimestamp;

                  // Interpolation weight: ratio of current out-timestamp inside the step
                  let w = 0;
                  if (stepDuration > 0) {
                    w = (t_out - T_t) / stepDuration;
                  }
                  w = Math.max(0, Math.min(1, w)); // Clamp to [0, 1] bounds

                  // Apply S-Curve (Smoothstep) to sharpen intermediate frames and reduce ghosting/blur
                  const wEased = w * w * (3 - 2 * w);

                  const canvas = intState.blendCanvas!;
                  const ctx = intState.blendCtx!;
                  ctx.clearRect(0, 0, width, height);

                  // Extract underlying WebCodecs VideoFrame resources
                  const frameT = F_t.toVideoFrame();
                  const frameTPlus1 = F_tPlus1.toVideoFrame();

                  // Canvas composite ops: Blend F_t and F_tPlus1 correctly using standard opaque blending.
                  // In 2D Canvas context, drawing with alpha < 1 over a transparent or cleared black background
                  // results in a translucent, semi-transparent frame, causing severe flickering/darkness.
                  // To fix this, we first draw F_t fully opaque, and then paint F_tPlus1 over it with opacity "wEased".
                  ctx.globalAlpha = 1.0;
                  ctx.drawImage(frameT, 0, 0, width, height);

                  ctx.globalAlpha = wEased;
                  ctx.drawImage(frameTPlus1, 0, 0, width, height);

                  // Close frames immediately to protect browser thread from heavy texture leaking
                  frameT.close();
                  frameTPlus1.close();

                  // Build the interpolated VideoSample directly from the compiled canvas
                  // MediaBunny will inspect the canvas and turn it into a VideoFrame automatically.
                  const blendedSample = new (sample.constructor as any)(canvas, {
                    timestamp: t_out,
                    duration: frameInterval,
                  });

                  results.push(blendedSample);
                  intState.nextOutputTimestamp += frameInterval;
                }

                // Cycle references
                F_t.close();
                intState.lastSample = F_tPlus1.clone();

                return results;
              };
            } else {
              // Default Frame duplication mode
              videoConfig.frameRate = fpsVal;
              logger.log(`Setting output target frame rate: ${fpsVal} FPS (continuous repeating mode).`);
            }
          }
        }
      }

      // Handle rotation degrees
      const rVal = parseInt(rotateCorrection.value) as Rotation;
      if (rVal !== 0) {
        videoConfig.rotate = rVal;
        videoConfig.forceTranscode = true; // Rotations require frame-by-frame renders
        logger.log(`Applying manual rotation adjustment: ${rVal}° CW.`);
      }

      videoConfig.allowRotationMetadata = allowRotMetadata.checked;

      // 3. Setup Audio Settings
      const audioConfig: ConversionAudioOptions = {};

      if (hasAddedAudio) {
        audioConfig.discard = true;
      } else if (audioModeMute.checked) {
        logger.log("🔇 Mutex setting: Stripping entire audio stream from output.");
        audioConfig.discard = true;
      } else if (!wantsFastCopy && getSpeed() && getSpeedAudioMode() === "remove") {
        logger.log("🔇 Speed change is on with audio set to Remove: dropping the audio track.");
        audioConfig.discard = true;
      } else if (audioModeCopy.checked) {
        logger.log("⚡ Audio block: Direct pass-through copy selected.");
        audioConfig.forceTranscode = false;
      } else if (audioModeTranscode.checked) {
        audioConfig.forceTranscode = true;
        audioConfig.codec = audioCodec.value as AudioCodec;
        audioConfig.bitrate = parseInt(audioBitrate.value);

        const chan = parseInt(audioChannels.value);
        if (chan > 0) audioConfig.numberOfChannels = chan;

        const rate = parseInt(audioSamplerate.value);
        if (rate > 0) audioConfig.sampleRate = rate;

        logger.log(
          `Transcoding Audio Stream: ${audioConfig.codec} at ${parseInt(audioBitrate.value) / 1000}kbps, SampleRate: ${rate || "Original"}, Channels: ${chan || "Original"}`,
        );
      }

      // 4. Construct boundaries for Trimming Options. The conversion spans the
      // first section's start to the last section's end; with several sections,
      // process hooks drop samples in the gaps and close up the timeline.
      const trimConfig: { start?: number; end?: number } = {};
      let outputDuration = sourceVideoDuration;
      if (ranges) {
        trimConfig.start = ranges[0].start;
        trimConfig.end = ranges[ranges.length - 1].end;
        outputDuration = ranges.reduce((sum, r) => sum + (r.end - r.start), 0);
        logger.log(
          `Clip window enabled: ${ranges.map((r) => `${r.start.toFixed(2)}s–${r.end.toFixed(2)}s`).join(", ")} (output duration: ${outputDuration.toFixed(2)}s)`,
        );
      }

      if (ranges && ranges.length > 1) {
        if (wantsFastCopy) {
          throw new Error("Joining several parts requires re-encoding. Turn off Fast Copy, keep a single part, or export each part as its own file.");
        }
        // Map a timestamp (relative to the trim start) to its place in the joined
        // output, or null when it falls in a gap between sections.
        const mapTime = createSectionMapper(ranges);

        const innerVideoProcess = videoConfig.process;
        videoConfig.process = (sample) => {
          const t = mapTime(sample.timestamp);
          if (t === null) return null;
          sample.setTimestamp(t);
          return innerVideoProcess ? innerVideoProcess(sample) : sample;
        };

        if (!audioConfig.discard && audioModeCopy.checked) logger.log("Audio will be re-encoded to join sections.");
      }

      // Speed change: retime the audio to match the video (after any section
      // joining), either time-stretched (pitch kept) or resampled (pitch shifts).
      const audioSpeed = wantsFastCopy ? null : getSpeed();
      if (!audioConfig.discard) {
        const mode = getSpeedAudioMode() as AudioSpeedMode;
        audioConfig.process = createEditedAudioProcess(ranges, audioSpeed, mode);
        if (audioSpeed) logger.log(`Audio ${mode === "stretch" ? "time-stretched (pitch kept)" : "resampled (pitch shifts)"} to ${audioSpeed}× speed.`);
      }

      // Voice enhancement runs last on the audio, after section joining and speed
      // change. It needs the audio re-encoded, so it overrides a raw copy.
      const enhance = !wantsFastCopy && !audioConfig.discard && sourceHasAudio ? voiceEnhance.getOptions() : null;
      if (enhance) {
        const track = await sourceInput.getPrimaryAudioTrack();
        if (track) {
          voiceCancelRequested = false;
          const setup = await setupVoiceEnhance({
            track,
            options: enhance,
            span: ranges ? { start: ranges[0].start, end: ranges[ranges.length - 1].end } : null,
            ranges: ranges ?? [],
            onStatus: (message) => (progressTitle.textContent = message),
            isCancelled: () => voiceCancelRequested,
          });
          if (setup.sampleRate) {
            if (audioConfig.sampleRate && audioConfig.sampleRate !== setup.sampleRate) {
              logger.log(`🧠 AI noise reduction works at ${setup.sampleRate} Hz; overriding the ${audioConfig.sampleRate} Hz output setting.`);
            }
            audioConfig.sampleRate = setup.sampleRate;
          }
          audioConfig.forceTranscode = true;
          audioConfig.process = setup.wrap(audioConfig.process);
          logger.log(
            `🎙️ Voice enhance on (audio is re-encoded)${setup.denoised ? " with AI noise reduction" : ""}${enhance.targetDb !== null ? `, loudness gain ${setup.gainDb >= 0 ? "+" : ""}${setup.gainDb.toFixed(1)} dB` : ""}.`,
          );
        }
      }

      // AI upscale wraps the finished video process chain, so it sees exactly the
      // frames that will be encoded (after time-lapse, blending and section joins).
      if (wantsUpscale) {
        const modelId = upscaleModel.value as UpscaleModelId;
        const upscaler = await createFrameUpscaler(modelId, (message) => {
          progressTitle.textContent = message;
        });
        videoConfig.process = createUpscaleProcess(upscaler, videoConfig.process, upscaleResize);

        // Tell the encoder the final frame size (crop is applied after rotation)
        const cropForFrames = videoConfig.crop ?? hookCrop;
        let frameW = cropForFrames?.width ?? sourceVideoWidth;
        let frameH = cropForFrames?.height ?? sourceVideoHeight;
        if (!cropForFrames && (rVal === 90 || rVal === 270)) [frameW, frameH] = [frameH, frameW];
        videoConfig.processedWidth = upscaleResize?.width ?? frameW * OUTPUT_SCALE;
        videoConfig.processedHeight = upscaleResize?.height ?? frameH * OUTPUT_SCALE;
        logger.log(
          `✨ AI upscale (${upscaler.label}): ${frameW}x${frameH} → ${frameW * OUTPUT_SCALE}x${frameH * OUTPUT_SCALE}` +
            (upscaleResize ? `, then resized to ${upscaleResize.width}x${upscaleResize.height}` : ""),
        );
      }

      // Social "fit": letterbox the finished frames (after upscale) into the target size.
      // The same hook sizes frames that our own crop hook cut out.
      const behind = videoBg.getVideoOptions()?.fill === "transparent" ? "transparent" : "#000000";
      const letterboxTarget: SocialTarget | null =
        social?.mode === "fit"
          ? social.target
          : social && hookCrop && !wantsUpscale
            ? { ...social.target, background: behind, fit: "cover" }
            : hookResize
              ? { ...hookResize, background: behind }
              : null;
      if (letterboxTarget) {
        videoConfig.process = createLetterboxProcess(letterboxTarget, videoConfig.process);
        videoConfig.processedWidth = letterboxTarget.width;
        videoConfig.processedHeight = letterboxTarget.height;
        if (social?.mode === "fit") {
          logger.log(
            `📱 Social format: ${social.preset.label}, fit over ${social.target.background === "blur" ? "a blurred background" : social.target.background}.`,
          );
        }
      }

      // Burned-in captions: drawn on each frame right after the crop (below), before
      // sections / speed retime it, so the frame's time maps straight back to
      // source time, then to the edited caption timeline. The conversion starts
      // its timestamps at the trim start, or at the file's first timestamp without a trim.
      const captionBurn = captionPanel.getBurnIn();
      if (captionBurn && wantsFastCopy) {
        logger.log("💬 Captions not burned in: Fast Copy doesn't re-encode the video.");
      } else if (captionBurn) {
        const base = trimConfig.start ?? Math.max(0, await sourceInput.getFirstTimestamp());
        videoConfig.process = createCaptionProcess(
          captionBurn.cues, captionBurn.style, (t) => captionBurn.toCaptionTime(t + base), videoConfig.process,
        );
        logger.log(`💬 Burning in ${captionBurn.cues.length} captions.`);
      }

      // Background removal runs right after the crop, before captions (so they stay
      // on top). Frames in the gaps between trim sections are left alone.
      const bgOptions = videoBg.getVideoOptions();
      if (bgOptions && wantsFastCopy) {
        logger.log("🪄 Background not removed: Fast Copy doesn't re-encode the video.");
      } else if (bgOptions) {
        const problem = transparencyProblem(bgOptions.fill, outFormat.value, outVcodec.value, wantsUpscale);
        if (problem) throw new Error(problem);
        if (bgOptions.fill === "transparent") videoConfig.alpha = "keep";
        const matter = await createBackgroundMatter(bgOptions.model, (message) => {
          progressTitle.textContent = message;
        });
        const kept = ranges && ranges.length > 1 ? createSectionMapper(ranges) : null;
        videoConfig.process = createBackgroundProcess(
          createFrameCompositor(matter, bgOptions),
          videoConfig.process,
          kept ? (t) => kept(t) !== null : undefined,
        );
        logger.log(`🪄 Removing the background on every frame (${matter.label}, ${bgOptions.fill === "image" && !bgOptions.image ? "color" : bgOptions.fill} background).`);
      }

      // Our own crop runs first in the frame chain (outermost hook). With AI upscale
      // on, the upscale step already set the processed size from the cropped frame.
      if (hookCrop) {
        // Frame times count from the trim start (or the file's first timestamp); the path uses source time
        const base = trimConfig.start ?? Math.max(0, await sourceInput.getFirstTimestamp());
        videoConfig.process = createCropProcess(
          hookCrop, videoConfig.process, cropPath ? (t) => cropPath(t + base) : undefined,
        );
        if (!wantsUpscale && !letterboxTarget) {
          videoConfig.processedWidth = hookCrop.width;
          videoConfig.processedHeight = hookCrop.height;
        }
      }

      let mixSource: AudioBufferSource | null = null;
      if (mixBuffer) {
        composedOutput = output;
        mixSource = new AudioBufferSource({ codec: isMp4 ? "aac" : "opus", bitrate: 128_000 });
        output.addAudioTrack(mixSource);
        output.setMetadataTags(privacyOutputTags(await sourceInput.getMetadataTags()));
      }

      // Initialize the Conversion engine thread
      currentActiveConversion = await Conversion.init({
        input: sourceInput,
        output,
        video: videoConfig,
        audio: audioConfig,
        trim: ranges ? trimConfig : undefined,
        composable: hasAddedAudio,
        tags: privacyTags(),
      });

      if (!currentActiveConversion.isValid) {
        logger.error("Transcode pipeline validation failed!");
        const discarded = currentActiveConversion.discardedTracks;
        discarded.forEach((track) => {
          logger.warn(`Track ${track.track.id} discarded. Reason: ${track.reason}`);
        });
        throw new Error(`Chosen tracks make for an invalid or unsupported file conversion combination.`);
      }

      // Calculate maximum target duration to display progress properly
      // (progress is reported against the source span, including skipped gaps)
      const totalToProcess = ranges ? trimConfig.end! - trimConfig.start! : sourceVideoDuration;

      // Progress updates mapping
      currentActiveConversion.onProgress = (progress, processedTime) => {
        const pct = Math.min(100, Math.round(((jobIndex + progress) / jobCount) * 100));
        progressPercentage.textContent = `${pct}%`;
        conversionProgress.value = pct;
        progressTitle.textContent = `${label}Transcoding active clip frames (${Math.round(progress * 100)}%)`;

        progressTimeProcessed.textContent = `Processed Time: ${processedTime.toFixed(1)}s / ${totalToProcess.toFixed(1)}s`;

        const curTime = performance.now();
        const elapsedSec = (curTime - startTime) / 1000;
        if (processedTime > 0) {
          const speedMultiplier = processedTime / elapsedSec;
          progressSpeed.textContent = `Processing speed: ${speedMultiplier.toFixed(2)}x real-time`;
        }
      };

      logger.log("🚀 Launching conversion backend. Please wait...");
      mixSignal.throwIfAborted();
      if (mixSource && mixBuffer) {
        await output.start();
        const source = mixSource;
        await Promise.all([
          executeCancelable(currentActiveConversion, mixSignal),
          source.add(mixBuffer).then(() => source.close()),
        ]);
        mixSignal.throwIfAborted();
        await output.finalize();
        mixSignal.throwIfAborted();
      } else {
        await executeCancelable(currentActiveConversion, mixSignal);
      }

      // 5. Package output buffer and reveal details
      const finalBuffer = outputTarget.buffer;
      if (!finalBuffer) {
        throw new Error("Conversion processed but target buffer remains empty!");
      }

      const mime = isMp4 ? "video/mp4" : "video/webm";
      const ext = isMp4 ? "mp4" : "webm";

      return { blob: new Blob([finalBuffer], { type: mime }), data: new Uint8Array(finalBuffer), ext, ranges };
    }
  }

  // Cancellation hookup
  cancelBtn.addEventListener("click", async () => {
    voiceCancelRequested = true;
    audioMixAbort?.abort();
    if (currentActiveConversion) {
      logger.log("Requesting cancellation of active codec processors...");
      // A video export stops through the abort signal above (see src/cancelableConversion.ts)
      if (!videoExportRunning) await currentActiveConversion.cancel();
    }
  });

  // --- Extract Audio: the video's audio track as a download or into the audio editor ---
  const extractFormat = root.getElementById("extract-format") as HTMLSelectElement;
  const extractBitrate = root.getElementById("extract-bitrate") as HTMLSelectElement;
  const extractExportBtn = root.getElementById("extract-export-btn") as HTMLButtonElement;
  const extractEditBtn = root.getElementById("extract-edit-btn") as HTMLButtonElement;
  const extractStatus = root.getElementById("extract-status") as HTMLElement;
  let extractUrl: string | null = null;

  const syncExtractBitrate = () => (extractBitrate.disabled = !!AUDIO_FORMATS[extractFormat.value]?.lossless);
  extractFormat.addEventListener("change", syncExtractBitrate);
  void markSupportedAudioFormats(extractFormat).then(syncExtractBitrate);

  async function runExtract(mode: "export" | "edit") {
    if (!currentFile || !currentSourceInput) {
      alert("Please load a video first.");
      return;
    }
    if (!sourceHasAudio) {
      alert("This video has no audio track.");
      return;
    }
    // Handing off to the audio editor keeps it lossless; enhancing happens there
    const spec = mode === "edit" ? AUDIO_FORMATS.wav : AUDIO_FORMATS[extractFormat.value] || AUDIO_FORMATS.mp3;
    const enhance = mode === "export" && !fastCopyTag.checked ? voiceEnhance.getOptions() : null;
    const dot = currentFile.name.lastIndexOf(".");
    const baseName = `${dot > 0 ? currentFile.name.slice(0, dot) : currentFile.name}_audio`;

    voiceCancelRequested = false;
    extractExportBtn.disabled = extractEditBtn.disabled = convertBtn.disabled = true;
    cancelBtn.style.display = "";
    progressSection.style.display = "block";
    outputPlaceholder.style.display = "none";
    progressTitle.textContent = "Extracting audio...";
    progressPercentage.textContent = "";
    uiProgressStart(progressSection, conversionProgress);
    progressTimeProcessed.textContent = "";
    progressSpeed.textContent = "";
    extractStatus.textContent = "";

    try {
      const file = await extractAudio({
        input: currentSourceInput,
        baseName,
        spec,
        bitrate: parseInt(extractBitrate.value) || 192000,
        ranges: keptParts.getRanges(),
        enhance,
        onStatus: (message) => (progressTitle.textContent = message),
        onProgress: (fraction) => {
          const pct = Math.min(100, Math.round(fraction * 100));
          progressPercentage.textContent = `${pct}%`;
          conversionProgress.value = pct;
          progressTitle.textContent = `Extracting audio (${pct}%)`;
        },
        onConversion: (conversion) => (currentActiveConversion = conversion),
        isCancelled: () => voiceCancelRequested,
      });
      logger.log(`🎵 Extracted audio: ${file.name} (${formatBytes(file.size)}).`);

      if (mode === "edit") {
        await handleFileLoad(file);
        return;
      }
      if (extractUrl) URL.revokeObjectURL(extractUrl);
      extractUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = extractUrl;
      link.download = file.name;
      link.textContent = "Download again";
      extractStatus.replaceChildren(`Saved ${file.name} (${formatBytes(file.size)}). `, link);
      link.click(); // start the download straight away; the link stays for another go
    } catch (error: any) {
      if (error.name === "ConversionCanceledError" || error.message?.includes("canceled")) {
        logger.warn("Audio extraction canceled.");
      } else {
        logger.error("Audio extraction failed: ", error);
        alert(`Audio extraction failed: ${error.message || error}`);
      }
    } finally {
      extractExportBtn.disabled = extractEditBtn.disabled = convertBtn.disabled = false;
      cancelBtn.style.display = "none";
      progressSection.style.display = "none";
      uiProgressEnd(progressSection);
      if (resultSection.style.display === "none") outputPlaceholder.style.display = "";
      currentActiveConversion = null;
    }
  }
  extractExportBtn.addEventListener("click", () => void runExtract("export"));
  extractEditBtn.addEventListener("click", () => void runExtract("edit"));

  // --- Export as GIF: reads trim / crop / speed from the panels above ---
  const scenePanel = createScenePanel(root, {
    getInput: () => currentSourceInput,
    getFileName: () => currentFile?.name ?? null,
    media: previewVideo,
    keepRanges: (ranges) => {
      keptParts.set(ranges);
      (root.getElementById("panel-trim") as HTMLDetailsElement).open = true;
    },
    getOutputSettings: () => ({
      container: (root.getElementById("out-format") as HTMLSelectElement).value,
      codec: (root.getElementById("out-vcodec") as HTMLSelectElement).value as VideoCodec,
      quality: parseInt((root.getElementById("out-quality") as HTMLInputElement).value) || 3,
    }),
  });

  const gifPanel = createGifPanel(root, {
    getInput: () => currentSourceInput,
    getFileName: () => currentFile?.name ?? null,
    getSourceDuration: () => sourceVideoDuration,
    getRegion: () =>
      !currentSourceInput || !sourceVideoWidth
        ? null
        : enableCropVideo.checked && videoCrop.width && videoCrop.height
          ? { ...videoCrop }
          : { x: 0, y: 0, width: sourceVideoWidth, height: sourceVideoHeight },
    getRegionPath: async (onStatus, isCancelled) => {
      if (!enableCropVideo.checked) return null;
      const controller = new AbortController();
      const poll = setInterval(() => isCancelled() && controller.abort(), 100);
      try {
        return await getCropPath(onStatus, controller.signal);
      } catch (error) {
        throw controller.signal.aborted ? new Error("GIF export canceled.") : error;
      } finally {
        clearInterval(poll);
      }
    },
    getRanges: () => keptParts.getRanges(),
    getSpeed: () => getSpeed(),
  });

  // --- Export Frame: the frame under the playhead as an image, or into the image editor ---
  const isVideoCropped = () => enableCropVideo.checked && !!videoCrop.width && !!videoCrop.height;
  const framePanel = createFramePanel(root, {
    getInput: () => currentSourceInput,
    getFileName: () => currentFile?.name ?? null,
    getRegion: () =>
      !currentSourceInput || !sourceVideoWidth
        ? null
        : isVideoCropped()
          ? { ...videoCrop }
          : { x: 0, y: 0, width: sourceVideoWidth, height: sourceVideoHeight },
    isCropped: isVideoCropped,
    media: previewVideo,
    openFile: (file) => handleFileLoad(file),
  });

  function getVideoAudioTimeline() {
    if (!currentSourceInput) throw new Error("Load a video before adding audio.");
    const ranges = keptParts.getRanges();
    const speed = fastCopyTag.checked ? 1 : getSpeed() ?? 1;
    const duration = (ranges
      ? ranges.reduce((sum, range) => sum + range.end - range.start, 0)
      : sourceVideoDuration) / speed;
    return { input: currentSourceInput, ranges, speed, speedAudio: getSpeedAudioMode(), duration };
  }

  // --- Captions: transcribe, export subtitles, burn in (reads the crop for its preview) ---
  const captionPanel = createCaptionPanel(root, {
    getInput: () => currentSourceInput,
    getFileName: () => currentFile?.name ?? null,
    getTimeline: () => currentSourceInput ? getVideoAudioTimeline() : null,
    getAddedAudio: () => addedAudioPanel?.getCaptionAudio() ?? null,
    isAddedAudioBusy: () => addedAudioPanel?.isLoading() ?? false,
    video: previewVideo,
    getFrame: () =>
      !currentSourceInput || !sourceVideoWidth
        ? null
        : {
            region:
              enableCropVideo.checked && videoCrop.width && videoCrop.height
                ? { ...videoCrop }
                : { x: 0, y: 0, width: sourceVideoWidth, height: sourceVideoHeight },
            width: sourceVideoWidth,
            height: sourceVideoHeight,
          },
    onTranscribed: (words, levels) => transcriptEdit.useTranscript(words, levels),
  });

  // --- Edit by Transcript: cut words / pauses / fillers ---
  const transcriptEdit = createTranscriptEditPanel(root, {
    getInput: () => currentSourceInput,
    getDuration: () => sourceVideoDuration,
    media: previewVideo,
    applyRanges: (ranges) => {
      if (ranges) keptParts.set(ranges);
      else keptParts.clear();
    },
    onTranscribed: (words) => captionPanel.useTranscript(words),
  });

  addedAudioPanel = createVideoAudioPanel(root, {
    video: previewVideo,
    getTimeline: getVideoAudioTimeline,
    onChange: () => {
      updateProcessingModeUI();
      updateSizeEstimate();
      captionPanel.onAudioChanged();
    },
  });

  // --- Home: clicking the title unloads everything and returns to the entry screen ---
  const homeLink = root.getElementById("home-link") as HTMLAnchorElement;

  function goHome() {
    if (fileOrganizerWorkflow.isMoving()) {
      alert("Finish or cancel the file transfer before leaving Organize files.");
      return;
    }
    projectAutosave?.close();
    folderWorkspace?.release();
    fileOrganizerWorkflow.setActive(false);
    audioMixAbort?.abort();
    addedAudioPanel?.reset();
    gifPanel.dispose();
    captionPanel.dispose();
    transcriptEdit.reset();
    videoTranscript.reset();
    // A video export stops through the abort signal above (see src/cancelableConversion.ts)
    if (currentActiveConversion && !videoExportRunning) void currentActiveConversion.cancel();
    imageWorkflow?.setActive(false);
    audioWorkflow?.setActive(false);
    imageWorkflow?.dispose();
    audioWorkflow?.dispose();
    imageBatchWorkflow?.dispose();
    videoBatchWorkflow?.dispose();
    audioBatchWorkflow?.dispose();
    joinedFile = null;
    timelineWorkflow?.dispose();
    if (currentSourceInput) {
      currentSourceInput.dispose();
      currentSourceInput = null;
    }
    currentFile = null;

    previewVideo.pause();
    if (previewVideo.src) URL.revokeObjectURL(previewVideo.src);
    previewVideo.removeAttribute("src");
    if (outputVideo.src) URL.revokeObjectURL(outputVideo.src);
    outputVideo.removeAttribute("src");
    resultSection.style.display = "none";
    imageResultSection.style.display = "none";

    // Allow re-selecting the same file(s) to fire "change" again
    videoFileInput.value = "";
    loadedFileSection.style.display = "none";
    featureOverview.hidden = false;
    void projectAutosave?.showCard();
    themeElement.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  homeLink.addEventListener("click", (e) => {
    e.preventDefault();
    goHome();
  });

  if (autosave && typeof indexedDB !== "undefined") {
    projectAutosave = createProjectAutosave({
      ...(typeof autosave === "object" ? autosave : {}),
      root,
      open: async (project, files) => {
        showTimeline();
        if (await timelineWorkflow!.restore(project, files)) return timelineWorkflow!.autosave;
        // Something else may have been opened meanwhile: leave that alone
        if (timelineWorkspace.style.display !== "block") return null;
        goHome();
        showLoadError("The saved timeline wasn't reopened. It's still saved, so you can try again.");
        return null;
      },
    });
  }
}

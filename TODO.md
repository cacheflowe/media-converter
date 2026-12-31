# Media Converter — TODO / Roadmap

Working list of planned work. Loosely ordered; not all required for a first release.

## Planned

- [ ] **Timeline: what it can't do yet.** Following a person, resizing or rotating a clip, recording narration,
      and separate volumes per clip.
      Still to check on phones: 4K, HEVC / HDR and long clips.
- [ ] **Back up more than the timeline and kept parts**: crop, the main editor's captions, transcript edits, added audio,
      settings, and finished recordings (`src/projectAutosave.ts`).

- [ ] **Live background blur / replace in camera recording.**
      Reuse `createFrameCompositor()` (src/videoBackground.ts) on the camera preview loop. MODNet on
      WebGPU should manage roughly real time at the 512 px matte size; fall back to recording plain
      video (and removing the background afterwards) when it can't keep up.

- [ ] **More OCR.** Follow-ups to Extract Text: a Privacy pass option that redacts detected text
      (all, or just emails and phone numbers) through the existing redaction mask; an OCR step in the
      image batch (a .txt per file or one CSV); reading the current video frame, or each detected scene
      of a screen recording; a Latin (32 languages) recognizer option.

## To explore later

- [ ] **Higher-quality tab capture via Chrome's `Page.startScreenRecording`.**
      [chrome-capture](https://github.com/paulirish/chrome-capture) (Apache-2.0) uses this DevTools
      protocol API (Chrome 153+): Chrome encodes the tab to AV1 MP4 itself, at 60–120 fps up to 2160p,
      with no picker prompt and no load on the recorded page. It's a Node tool that launches Chrome and
      talks CDP, so it can't run in this frontend-only app as-is. The one frontend-compatible route
      seems to be a companion Chrome extension (`chrome.debugger` can call the API on a real tab) that
      hands the MP4 back to the page. Open questions: whether that's worth an extension, and whether
      the video workspace handles AV1 MP4 input well.

## Done

- [x] **Lossless and per-clip export on the timeline** (`src/losslessCopy.ts`): copy the original video and sound without
      re-encoding, joined or one file per clip.

- [x] **Timeline editor** (`src/timelineWorkflow.ts`): one row of clips with captions and added audio in lanes below,
      voice cleanup, a crop per clip, backup, and one export from the originals. It replaced the video
      Time Crop and Join & edit; audio keeps Time Crop.

- [x] **Time Crop backup** (`src/project.ts`, `src/projectStore.ts`, `src/projectAutosave.ts`): cuts save as
      you make them and can be resumed from the start screen, with the video linked or copied.

- [x] **Join & edit**: several sections per clip, one drag-to-reorder list across clips, and Continue to
      edit / Back to clips between Join videos and the main editor.

- [x] **Follow a person (auto-reframe)** (`src/subjectTracking.ts`, `src/personDetector.ts`, `src/followPanel.ts`).
      MediaPipe person detection moves the crop box through the video, with smoothing, cuts and per-shot choices.

- [x] **Folder workspace** (`src/folderWorkspace.ts`, `src/folderPanelDock.ts`, `src/folderActions.ts`,
      `src/folderMemory.ts`): one folder view for Choose folder and Organize files; Edit / Batch / Join in
      the middle column, Send to a project in the third, and the folder panel docked under the editor.
- [x] **Organizer folder trees**: source and destination browse with the shared folder tree; the destination
      column is a tree, a Send to list and a collapsed Saved folders disclosure.

- [x] **Save to folder** (`src/outputFolder.ts`, `src/outputFolderPanel.ts`, `src/uiFolderTree.ts`):
      a persisted output folder with a file-explorer subfolder tree in each output column; every
      export and download saves there (no overwrites, download fallback) until it is turned off.

- [x] **One feature-switch pattern** (`uiSwitchGroup()`, `.ui-switch-group`): every toggleable tool uses the
      styled switch and shows its settings only while on (trim, crop, resize, speed, FPS, RIFE, upscale,
      background removal, social format, Enhance Voice, redaction, added audio, burned-in captions,
      bitrate override, batch resize).
- [x] **Scene detection follow-ups**: per-scene Play / Trim to scene / Download buttons, and a Very
      high sensitivity for subtle changes.
- [x] **Extract text (OCR)** for images (`src/ocr.ts`, `src/ocrPanel.ts`): PaddleOCR PP-OCRv5 mobile
      on onnxruntime-web, line boxes over the preview, a Text canvas tool with click / drag / Shift
      selection, Copy and Download .txt.
- [x] **Background removal for video** (`src/videoBackground.ts`): per-frame MODNet / ORMBG matte
      on a small copy, scaled up and smoothed between frames; blur / color / image / transparent
      (WebM + VP9 with alpha) backgrounds; runs after crop, before captions, skipping trim gaps;
      one-frame preview. Not yet live in camera recording.
- [x] **AI batch mode**: upscale + background removal for image batches; upscale, background
      removal and Enhance Voice for video batches; Enhance Voice for audio batches. Shared
      `upscaleCard()` / `bgRemoveCard()` / `enhanceVoiceCard()` and `bindBgRemoveControls()`.
- [x] **Edit video by transcript** (`src/transcriptEdit.ts`, `src/transcriptEditPanel.ts`): the
      transcript as a document — select words / sentences and cut them; pauses from the audio's
      loudness (adaptive threshold) as cuttable chips; one-click cut pauses / fillers with shortest
      pause and padding settings; edits become Time Crop sections; one transcript shared with Captions.
- [x] **UI cleanup pass**: sliders moved to `uiRangeField()` (value chip, filled track, end
      labels), unit number fields to `uiNumberField()`, the timeline gained zoom / pan, and the
      caption editor retimes on a timeline with `m:ss.cc` fields and icon buttons instead of
      nudge buttons.
- [x] **Trim timeline** (`src/uiTimeline.ts`, UI kit): replaced the stacked range sliders with a
      custom timeline — filmstrip (video) / waveform (audio) track, grips plus a draggable range body,
      dimmed gaps, playhead scrubbing, ruler, drag bubble, Shift fine control, keyboard sliders — and
      `m:ss.cc` time fields. Used by video and audio trim, Join clip trims and Add Audio.
- [x] **Scene detection** (`src/sceneDetect.ts`, `src/scenePanel.ts`): thumbnail-size decode,
      histogram + RGB difference against a moving average (fast motion isn't a cut), sensitivity
      and shortest-scene settings; scene list with thumbnails and Play; keep selected scenes as
      Time Crop sections (main export re-stitches) or download them as clips / ZIP.
- [x] **Privacy pass** (`src/privacy.ts`), on by default: lists GPS, device, dates, author,
      software, XMP/IPTC found in the source (JPEG/PNG/WebP scanner; container tags); video and
      audio exports (single, batch, extract audio, scene clips) write no tags unless the shared
      "Remove metadata" switch is turned off; image exports are always canvas re-encodes.
- [x] **Social format** for video and images (`src/socialFormat.ts`, `src/socialPanel.ts`): presets
      1:1, 4:5, 9:16, 16:9 and 1.91:1; crop to fill (aspect-locked crop box) or fit over a blurred /
      solid background. Video letterboxing runs as the last process hook (after AI upscale); on
      phones the fill size is applied in the same hook because the crop runs after Mediabunny's resize.
- [x] **Audio batching** (`src/audioBatchWorkflow.ts`): shared format/bitrate/sample rate/channels,
      per-file lengths, total size estimate, ZIP download; batch engine accepts custom input rows.
- [x] **Refactor**: `toolkitTemplate.ts` split into per-workspace fragments under `src/templates/`
      (verified byte-identical); `configCard()` / `consoleCard()` panel helpers; shared
      `src/sizeEstimate.ts`.
- [x] **Release sweep**: light/dark + 420px-wide screenshots of the new panels; keyboard-operable crop
      box with focus ring; inline "can't open this file" message instead of alerts; scoped
      `src/logger.ts` (global console capture is opt-in via `capture-console`, on for the standalone
      site; panel capped at 500 lines); `uiProgressStart/End` for `aria-busy` and an indeterminate
      bar before the first progress update; version 1.1.0.
- - [x] **Video → GIF export** ("🎞️ Export as GIF" panel, `src/gifPanel.ts`, `src/gifExport.ts`,
      `src/gifEncode.ts`; gifenc is a lazy chunk). Mediabunny `CanvasSink` frames honoring trim
      sections, crop and speed → area-average (box) downsampling → resampled to the GIF rate →
      one global palette + frame differencing (transparent unchanged pixels, disposal 1) → gifenc.
    - [x] Presets Tiny / Balanced / Sharp; manual width, height, fps, palette size, dither (off by
          default; ordered Bayer), loop, change tolerance, contrast/saturation boost.
    - [x] Size estimate (encodes the first ~1.5 s and extrapolates), size budget with warning,
          kept/merged frame counts, real-size + enlarged (pixelated) preview.
    - [x] **LED panel presets** (32×32, 64×32) for the street-sign project: center-crop to the
          output shape, exact pixel size, no dither, ≤256 colors, merged unchanged frames with
          exact 10 ms delay accounting (≥20 ms), 1.2 MB budget, GIF89a + NETSCAPE2.0 loop forever.
    - [x] URL-hash deep links (`#gif-preset=led32`, …), documented in the README.
- [x] **Add audio to video** — import an audio file to replace or mix with the original soundtrack
      (volumes, trim, offset, fades, synchronized mix preview) and **record narration** over a muted
      playback with a read-only progress timeline and time-left readout
      (`src/videoAudioPanel.ts`, `src/audioMix.ts`, `src/videoNarration.ts`).
- [x] **Captions** — Whisper speech-to-text in the browser, .srt/.vtt download, burned-in captions
      with word highlighting, caption editor (fix words, split/merge, retime), and caption sources
      (original soundtrack or added audio/narration).
- [x] **Transcript export** (.txt / .vtt) for audio and video.
- [x] **Join videos** — ordered clip list with per-clip trim, letterboxed mixed aspect ratios, clip
      audio, and "Edit joined video" handoff to the main editor.
- [x] **File organizer** — source/destination folders with project subfolders, previews, move/copy
      with verification, undo, keyboard shortcuts, and an audio-samples mode with auto-preview.
- [x] **Camera recording** — webcam/phone camera with portrait/square framing and dual-camera
      picture-in-picture / split-screen layouts.
- [x] **AI background removal** for images (ORMBG / MODNet, transparent or solid fill).
- [x] **Enhance Voice** — AI denoise, EQ, compressor, gate and loudness normalization.
- [x] **Image rotation** in 90° steps (preserves crop and redaction).
- [x] **Shared UI kit** (`src/ui-kit.css`, `src/uiKit.ts`) with a gallery in `tests/uiKit.html`.
- [x] **AI upscale 2x** (Real-ESRGAN via onnxruntime-web on WebGPU) for images and video:
      Quality (x2plus, 67 MB) and Fast (general-x4v3, 5 MB) models from Hugging Face, lazy-loaded and
      cached; 256px tiles with discarded overlap (no seams); alpha preserved for images; video runs as
      a process hook with resize moved after the upscale (`src/upscaler.ts`, `src/videoUpscale.ts`).
- [x] **RIFE frame interpolation** (RIFE 4.9, 21 MB) with its own panel: detected source fps,
      playback speed + output fps, Smoother / Slow-motion presets, live "frames added" summary,
      scene-cut fallback; composes with AI upscale (`src/frameInterpolation.ts`).
- [x] Shared ML runtime (`src/onnxRuntime.ts`): ORT JS as a lazy chunk, WASM from jsDelivr instead
      of bundled (Vite alias to the non-bundled entry), WebGPU detection with CPU fallback.
- [x] Screen capture screenshots: single-frame PNG grab (optional 3/5 s delay) into the image workspace.
- [x] Moved out of `media-utility-scripts` into its own repo; GitHub Pages deploys via Actions on
      every push to `main`, publishing the app, the component demo, and `dist-component/`.
- [x] UI: numbered column headings (Input / Conversion Settings / Output), centered title that
      returns to the start screen, drop zone sized like the capture card, and a loading state
      while a dropped file is parsed.
- [x] Tab `<title>`, emoji favicon, SEO meta tags, Open Graph / Twitter link preview tags, and JSON-LD structured data for the standalone site (`index.html`, `component-demo.html`).
- [x] Renamed the web component to `<media-converter>` (with a deprecated `<mediabunny-toolkit>` alias).
- [x] Audio as a first-class media kind — audio workspace with player, metadata, trim, and transcode
      (MP3/M4A/Opus/WAV/FLAC), encodable-format filtering, and a size estimate (`src/audioWorkflow.ts`).
- [x] Shadow-DOM web component + standalone site from one shared core.
- [x] 3-column workflow layout (info | settings | output) with container queries.
- [x] Collapsible `<details>` settings panels (all start collapsed).
- [x] Context-aware hiding under Fast Copy (resize/encoding panels; audio limited to keep/drop).
- [x] Split Output Profile into Codec / Compression / Rotation / Resample panels.
- [x] Live output-size estimate (bitrate × duration; crop/trim/resize/fps aware) under the render button.
- [x] Spatial video cropping with draggable preview overlay (mediabunny native crop).
- [x] Console/logs styled as a collapsible card in the output column.
- [x] Image batching — drop multiple images to enter batch mode: shared format + downscale-only
      resize (preset fills an editable max-dimension), per-file queue, "Download all" as a single
      dependency-free ZIP (`src/imageBatchWorkflow.ts`, `src/zip.ts`).
- [x] Audio waveform — decoded via WebAudio, peaks drawn to a canvas with trim-selection dimming,
      a playhead, and click-to-seek.
- [x] Standardized settings-panel spacing across all workspaces via `.settings-stack`.
- [x] Clipboard paste support — pasting an image (e.g. a screenshot) anywhere on the page feeds
      it into the same load/batch pipeline as drag-and-drop.
- [x] Lightweight Base64 PNG — image workspace has a "Copy Lightweight Base64 PNG" action that
      quantizes the current crop/redaction/resize result to an indexed-color PNG (`upng-js`,
      selectable palette size) and copies an `<img>` tag straight to the clipboard.
- [x] Shared-component refactor: `src/shared.ts` (formatters, quality maps, codec/format builders),
      `src/trimController.ts` (video + audio share the dual-handle trim), and `src/batchShared.ts`
      (generic queue/zip/thumbnail engine that both image and video batch build on).
- [x] Video batching — drop multiple videos: shared codec/quality/resize (downscale-only) + remove-audio,
      first-frame thumbnails, per-file conversion progress, ZIP download-all (`src/videoBatchWorkflow.ts`).

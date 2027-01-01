# Media Converter

A **100% in-browser** media converter for video, audio, and images. Nothing is
uploaded to a server — all decoding, transcoding, editing, and even the AI
upscaling and frame interpolation run locally in the browser, via
[MediaBunny](https://github.com/Vanilagy/mediabunny) on top of the native
**WebCodecs** API and [onnxruntime-web](https://onnxruntime.ai/) on **WebGPU**.

**Live:** https://cacheflowe.github.io/media-converter/

Features:

- **Video**: transcode (MP4/WebM, H.264/HEVC/VP9/VP8/AV1), quality/bitrate control,
  **Cut & Trim** (opens the video on the timeline, below; parts kept by scene detection or transcript
  edits can be played, switched off, or exported one per file), crop, resize, rotate, speed change /
  time-lapse (skip or motion-blur frames, pitch-preserving audio), frame-rate
  resampling (repeat or blend), audio transcode/copy/strip, **Enhance Voice**
  (same pass as in the Audio workspace), **Extract Audio** (export just the audio
  track, or open it in the audio editor), and fast-copy (no
  re-encode) export, **Export as GIF** (small, palette-optimized animated GIFs,
  including presets for tiny LED panels — see below), and **Captions** (Whisper
  speech-to-text in the browser, .srt / .vtt download, and burned-in captions with
  the spoken word highlighted, plus an editor to fix words, split / merge and retime captions).
- **Add audio to video**: import an audio file to replace or mix with the original
  soundtrack, with independent volumes, audio trim, start offset, and fades.
  Placement follows the edited video's timeline (after trims/section joins and
  speed changes); added audio keeps its own speed, is cut at the video end, and
  never changes video length. Prepare a synchronized video/audio preview before
  exporting. Mixing uses stereo 48 kHz audio, encoded as 128 kbps AAC for MP4 or
  Opus for WebM, and overrides the normal audio output/Enhance Voice settings.
  Captions can use the original soundtrack or added audio; Extract Audio still uses the original soundtrack. Audio preparation
  runs in memory, so long recordings may need substantial RAM.
- **Record narration**: in Add Audio, record a microphone take while a muted video
  preview plays from the current playhead, following kept trim sections and the
  edited speed. Test/select a microphone with a live level meter. Stop and keep a
  take, or discard it without replacing existing added audio. A read-only timeline
  shows where recording starts, a moving playhead while recording, and the time left
  (highlighted in the last 5 seconds). Narration uses the
  same trim, offset, volume, fades, mixing, and preview controls as imported audio.
  Recording stops at the clip end or when the tab is hidden; discarding, changing
  video settings, navigating home, or loading another file releases the microphone.
  Microphone access requires HTTPS or localhost. Choose **Added audio / narration**
  in Captions to transcribe a kept take.
- **Caption sources and timing**: select the original soundtrack or enabled added
  audio/narration, including on silent videos. The whole selected source is
  transcribed, so audio trim/offset and video trim/sections/speed can change
  without retranscribing or losing caption edits. Editor times refer to the
  selected source audio; caption clicks and playhead edits map to the video.
  Preview, .srt/.vtt downloads, and burn-in share the edited timeline, excluding
  trimmed words and clipping at the video end. Added speech keeps its own speed,
  just like the audio mix. The caption list follows the video and marks the caption at
  the playhead (it holds still while you type or scroll it). Replacing, removing, or disabling added audio clears
  its captions and cancels pending transcription. Changing caption sources also
  clears the previous source's captions. The source player still plays its original
  soundtrack; use **Prepare mix preview** in Add Audio to hear added audio.
- **AI for video**: 2x upscaling (Real-ESRGAN) and **RIFE** frame interpolation for
  smoother frame rates or slow motion — see below.
- **Image**: rotate in 90° increments, crop (drag handles + loupe), resize/scale presets, redaction brush
  (blur / pixelate / solid), **AI background removal** (ORMBG or MODNet on WebGPU/CPU with transparent or solid fill), **AI upscale 2x**, format + quality export
  (JPEG/PNG/WebP/AVIF), and a "lightweight Base64 PNG" (palette-quantized) copy.
  HEIC/HEIF photos are decoded on demand.
- **Extract text (OCR)** from an image, such as a screenshot: PaddleOCR runs in the
  browser and draws a box around each line on the preview. With the **Text** canvas
  tool, click lines or drag across a region to pick what to copy (Shift adds); with
  nothing selected, Copy and Download .txt use all the text — see below.
  Rotation precedes crop and resize; quarter turns swap the output dimensions
  and preserve the selected crop and redaction mask.
- **Audio**: waveform with Time Crop (multiple sections joined
  in order or exported one per file, section labels in file names, the
  **Start** / **Play section** / **Play all** transport, a download button per
  section), transcode to MP3/M4A/Opus/WAV/FLAC, and an
  optional **Enhance Voice** pass for voiceovers (AI noise reduction with the
  Resemble denoiser, low-cut, warmth/presence EQ, compressor, gentle noise gate,
  loudness normalization).
- **Text transcript**: use **Export transcript (.txt / .vtt)** in the audio or video
  workspace to transcribe the entire original audio track locally with Whisper.
  Optionally generate a timed WebVTT subtitle file alongside the UTF-8 text file.
  Neither download applies trims, enhancements, added audio, or caption edits.
  The model downloads on first use and is cached.
- **Batch**: drop several images, videos, or audio files to convert them with
  shared settings and download everything as one ZIP. Audio batches list each
  file's length and estimate the total output size. **AI batch mode**: image
  batches can AI-upscale and remove backgrounds; video batches can upscale, remove
  backgrounds and enhance the voice; audio batches can enhance the voice — the same
  pipelines as the single-file workspaces, applied to every file (queue rows show
  the running step; output names gain `_2x`, `_nobg`, `_voice`).
- **Remove background** (video): every frame is matted with MODNet (people, fast)
  or ORMBG (any subject) and placed over a blurred copy of the frame, a solid
  color, an image, or transparency (WebM + VP9, which keeps the alpha). It runs
  after the crop and before burned-in captions, skips frames in trim gaps, and
  smooths the matte between consecutive frames. **Preview current frame** shows
  the result on the player's frame before exporting.
- **Social format** (video and image): export at a fixed size for feeds and stories —
  Square 1:1 (1080×1080), Portrait 4:5 (1080×1350), Vertical 9:16 (1080×1920),
  Landscape 16:9 (1920×1080) or a 1.91:1 link card (1200×628). **Crop to fill** locks
  the crop box to the target aspect (drag it to choose what stays in frame);
  **Fit whole frame** keeps everything and fills the bars with a blurred, darkened
  copy of the picture or a solid color. While on, it replaces the Resize panel.
- **Follow a person** (video): under **Crop / Frame** (or **Follow a person** in Social
  Format), the crop box moves to keep the main person in frame, e.g. to turn 16:9
  footage into 9:16. It picks the largest, most central person, jumps at cuts, ignores
  small movements and eases the rest (**Smooth / Balanced / Quick**). **Find people**
  previews the move on the player; exporting runs it if you haven't. **Follow someone
  else** switches person at the playhead, and so does dragging the box onto them; drop
  it on an empty spot to hold it there. Each choice lasts until the next one or the next
  cut. The video export and GIF both use the moving crop, and Export Frame uses the box
  at the playhead. It can't be combined with Rotation Correction.
- **Scene detection** (video): finds the cuts between shots (a 0–100 sensitivity
  slider, from hard cuts only to every subtle change, and shortest scene 0.5–5 s) and lists each scene with a
  thumbnail and its own **Play**, **Keep only this** (cuts everything but that scene)
  and **Download** (that scene as a clip) buttons. Around 80 (Very high) it also catches subtle
  changes, but may split shots with steady camera motion; past 90 lighting changes and camera
  moves split too, so raise the shortest scene with it. Tick several scenes and
  **Keep scenes** to cut the rest, so the preview and every export follow them with every other setting
  (exported as separate files, each keeps its scene number: `scene01`, `scene03`…). **Open on the
  timeline** under Cut & Trim takes them along as clips to fine-tune;
  **Download clips** saves the selected scenes as separate files (a ZIP for several)
  using the Output Format, codec and quality.
- **Backup while you cut** (video): the timeline, and parts kept in the editor, save about a second after each
  change, and the start screen offers **Resume** or **Discard** after a crash, reload or
  trip Home, always on the timeline. Saving starts with the first real cut. Desktop Chrome and Edge keep a link to
  the original file when it was dropped or picked (reopening may ask for access); other
  browsers, phones and new recordings keep a copy in browser storage. With no room for a
  copy, the cuts are saved and Resume asks for the video (a timeline can also go on without
  a missing clip). Only the latest project is kept,
  one tab at a time saves, and browsers may clear stored data (Safari after about a week of
  use without a visit), so it's crash recovery, not an archive. Other settings (the main editor's
  crop, captions and audio) aren't saved yet. Off in embeds unless `autosave` is set.
- **Edit by transcript** (video): transcribe the soundtrack with Whisper and edit
  the video like a document. Click a word to jump there; drag, Shift+click or
  double-click (a sentence) to select, then Delete to cut or restore. Pauses (found
  from the audio's loudness, adapting to room tone) show as chips between words;
  **Cut pauses** and **Cut fillers** (um, uh, erm, …) remove them in one click,
  with adjustable shortest pause and padding kept around each cut. Every edit
  cuts the video, so preview playback, captions and every export follow it, and
  **Open on the timeline** brings the kept parts along as clips. Captions and this panel share one transcript.
- **Privacy pass** (on by default): every workspace's attributes card lists the
  identifying metadata found in the source — GPS location, device make/model,
  capture date, author, software, XMP/IPTC, title/comments — and exports drop it.
  Video and audio exports write no container tags; turn off **Remove metadata on
  export** to keep them (one setting, shared by every workspace and remembered in
  `localStorage`). Image exports are always re-encoded through a canvas, which
  writes no EXIF/XMP. JPEG, PNG and WebP sources are scanned; other image formats
  are only re-encoded.
- **Timeline** (cut one video, or join several): **Open on the timeline** under Cut & Trim, or drop several
  videos and select **Timeline** in the input card's toggle. Clips sit in one row that scrolls under a fixed
  playhead and plays straight through the cuts without joining first. Split, trim (drag
  a clip's ends), reorder (hold and drag, or Earlier / Later), duplicate, delete and add
  clips, with undo / redo and zoom. Keys: Space plays, S splits, Delete deletes, arrows
  step a frame (Shift = 1 s), Ctrl/⌘ + Z undoes. Shift slows any drag. **Export video** encodes once from the
  originals; **Continue to edit** opens the result in the main editor, and **Back to
  timeline** returns. **Captions** transcribes the clips (or adds captions by hand) and shows them in a lane under the clips: tap
  one to edit its text, drag its ends to retime it. They belong to their clip, so every split, trim, move, duplicate
  and undo carries them. They show on the preview, burn in during the single export, download as .srt / .vtt, and
  go along to the editor still editable. **Sound** adds music or voiceover files at the playhead, in rows below the
  captions with their waveforms: hold and drag to move one, drag its ends to trim it, tap it for its volume, fades and exact start.
  Added audio keeps its time on the timeline when the clips change and ends with the video (fading out if it was cut off). A
  separate slider sets the clips' own volume, and volumes can be changed while playing. **Enhance Voice** cleans up each
  clip's whole sound once, in the background, so you hear it on the timeline and cuts need no new pass; it can level
  clips recorded at different volumes, and leaves added audio alone. The export mixes everything as heard and says so
  if it got too loud. **Crop** shows the current clip's whole picture with a crop box: drag it or its corners. Each clip has its
  own crop, which splits and copies keep. The box keeps the output's shape, so a vertical or square output (Output settings) is
  filled without black bars, and follows if that shape changes; untick **Keep the output's shape** for any other box. With
  **Match first clip**, a free crop of the first clip sets the output size. **Use on all clips** copies a crop. The export
  crops the original pixels, in the same single encode. Continue to edit builds crops, added audio and cleanup into the joined video.
  **Export each clip as its own file** saves one file per clip (each row, or all in a ZIP), looking and sounding as on the timeline.
  **Copy without re-encoding** saves the original video and sound untouched, in seconds. A copy can only start at a key frame, so
  a clip may start a little before your cut; the card says which and by how much. Captions, crops, added audio, volumes, voice
  cleanup and a chosen output size need re-encoding and are left out (it lists them). Clips recorded in different
  formats can't be joined this way, but can be copied to separate files. Cuts, crops, captions, sound and
  output settings are backed up as you work.
- **Screen capture**: record a screen, window, or tab to MP4 (with tab/system
  audio and mic, and an optional **webcam picture-in-picture** in any corner;
  pick the mic and webcam with a live level meter and preview first),
  or grab a single-frame **screenshot** (optionally after a 3–5 s
  delay) as a PNG that opens straight in the image workspace, or **record
  audio only** (tab/system audio and/or mic) to a WAV that opens in the audio
  editor. **Start Screen Capture** reveals settings grouped into audio sources,
  webcam overlay, and recording quality, with separate recording and screenshot
  actions. Opening the settings does not start a recording or request permissions.
- **Camera recording**: record just yourself (no screen) with a webcam or phone
  camera, in the camera's own framing or cropped to **portrait 9:16** or
  **square**; pick the camera and mic first. Optional two-camera
  picture-in-picture and split-screen layouts combine both cameras into one
  recording, using the main camera's framing and one microphone. Availability
  depends on the device and browser; iPhone Safari may not support simultaneous
  cameras. If opening both fails, the app returns to one camera.
- **Input**: the **Convert and edit media** card's **Choose files** button (or a click on the
  card), drag & drop, or paste an image from the clipboard. A file
  that can't be opened returns to the start screen with an explanation and the
  supported formats.
- **Precise crop**: dragging a crop corner shows a loupe at 100%; hold Shift to double
  its zoom and move the corner more slowly; Shift slows moving the box too (video and image).
- **Keyboard crop**: Tab to the crop box's center grip, then use the arrow keys to
  move it, Shift+arrows to resize it, and Alt for 10-pixel steps (video and image).
- **Organize files**: open a source folder and a destination with project
  subfolders, preview images/video/audio, then click a folder's send arrow to move the
  selected file and advance to the next. Browse nested folders in an explorer-style
  folder tree on each side, filter the open folder's subfolders,
  add a **New folder** right in the destination tree, and optionally rename the destination file.
  Left/right arrows browse; **R** replays the current preview; keys 1–9 transfer to the currently numbered destinations
  when focus is outside text fields and players; **Ctrl/Cmd+Z** (or **Undo**) reverses recent moves or unchanged copies. Non-media
  files are available under **All files**. Requires desktop Chrome/Edge with
  directory-picker support on HTTPS or localhost; folder permissions are requested
  only when choosing or reconnecting a folder. No file uploads or directory access on page load.
  The source grid shows image and video thumbnails; video frames are decoded
  lazily, two at a time, and released when leaving or changing folders. Unsupported
  videos keep a **No preview** badge and can still be moved.
  **Audio samples** mode shows audio files in a single-column list and
  automatically previews the selected sample as you navigate or transfer it; you can
  turn auto-play off. If the browser blocks auto-play, use the audio player.
  **Restart** plays the current audio or video preview again from the beginning.
  A **Move / Copy** toggle at the top of the organizer lets you choose whether
  sending files moves or copies them, independent of whether you are working on
  **Images &amp; video** or **Audio samples**. **Move** is the default and requires
  acknowledging permanent source deletion; switching back to **Move** clears and
  re-requires that acknowledgment, and may request write access if the source was
  opened in Copy mode. **Copy** verifies the destination byte for byte, never
  deletes the source, blocks existing filenames, and advances to the next file.
  Failed or canceled copies may leave a destination file that must be checked
  before retrying.
  Hover over or keyboard-focus a video tile for a muted, looping preview; only
  one tile plays at a time. Leaving the tile, filtering, moving, or leaving the
  workspace releases playback. Unsupported/blocked playback keeps the still
  thumbnail with a **No hover preview** notice. The center preview stays manual.
  **Thumbnail size** changes the grid to three columns (Small), two (Medium,
  the default), or one (Large), without changing the selected file.
- **Folder workspace**: **Choose folder** in the Convert card (or drop a folder on the card,
  or open **Organize files**) shows a local folder's files in the first column: an
  explorer-style subfolder tree, type filter and thumbnails. The middle column previews the
  selected file and, under **Work on it**, offers **Edit** (also double-click a tile),
  **Batch convert** for several selected files of one type, and **Join** (on the timeline) for several videos.
  The editor or batch workspace then opens with the folder panel docked at the bottom of its
  first column, the files being worked on marked **Editing** / **In batch** / **On timeline**;
  scroll down and click another file to return to the folder view with it selected. The
  panel's chevron collapses it. **Back to 📂 …** sits above the editor, and again beside a
  finished result, to return to the folder with the edited file selected. When an export is
  saved into the folder being browsed (Save to pointing at it), the folder lists it at once,
  marked **Saved**. If a destination folder is open under **Send to a project**, exports from
  files opened here save straight into it: the editor's **Save to** card and its download
  button show that folder, changing it there changes the destination too, and your own
  **Save to** setting returns once you open files another way. The third column, **Send to a project**, moves or copies
  files into project folders (see below). The folder and subfolder are remembered: the
  Convert and Organize cards offer **or continue in 📂 …** on later visits (the browser asks
  for access again once per visit). Opening from Choose folder asks for read access only.
  Requires desktop Chrome/Edge.
- **Save to folder**: the **Save to** card at the top of each output column (above
  the export button) picks a local folder, then every export and download from the
  toolkit — conversions, batch files, scene clips, captions, OCR text — is written
  straight into it instead of the browser's Downloads. A file-explorer tree picks a
  subfolder (or create one with **New folder**); the choice is shared by every
  workspace and remembered between visits, and **Stop using folder** goes back to
  normal downloads. Existing files are never overwritten (`name (2).ext`); if a
  write fails, or the subfolder was removed, the file downloads normally and a
  notice says why. Batch **Save All** writes the files individually instead of a ZIP.
  Requires desktop Chrome/Edge; the folder permission is requested only when you
  choose or reconnect it.
- Live output-size estimate, original/output comparison, a diagnostics console,
  and a light/dark theme. Click the `<media-converter>` title to return to the
  start screen.

The video workspace groups trim/crop under **Editing**, resize/rotation/speed and
encoding preferences under **Video output**, soundtrack preferences under
**Audio output**, upscaling/interpolation/voice cleanup under **Enhancements**, and
imported audio/captions under **Additions**. The audio workspace also separates
**Editing**, **Audio output**, and **Enhancements** (Enhance Voice).
The conversion button and processed video preview stay together above
**Additional exports** (Extract Audio, GIF, Export Frame and transcript). Export Frame
saves the frame under the player's playhead at full resolution (crop box applied) as
PNG, JPEG or WebP, with frame-by-frame stepping, or opens it in the image editor.
The stream-copy toggle lives in **Output Format & Codec** and keeps its panel
accessible while hiding settings that require video re-encoding.

### Safe file organizing

Open **Organize files** from its starting card alongside conversion, screen capture,
and camera recording. The four cards share a row on desktop, use two columns on
medium screens, and stack on mobile; the organizer card notes its desktop browser requirement. Choose both folders,
pick **Move** or **Copy** under **Send to a project** in the third column (Move defaults on and requires
acknowledging permanent source deletion to enable the send arrows and shortcuts).
Both folders show as explorer-style trees: click a folder in the source tree to list
its files, and in the destination tree to open it. Every destination folder, the root
and the open folder included, has a send arrow at the end of its row that moves or copies
the selected files there (following Move / Copy). The open folder's first nine subfolders
show the numbers of the 1–9 shortcuts, and **Filter folders** narrows them. **New folder**,
the last row under the open folder, names and creates a subfolder in place.

Click a file to select and preview it. Ctrl/Cmd-click toggles individual selections;
Shift-click selects a range. **Select multiple files** enables ordinary-click toggling,
including on touch screens; **Select all shown** and **Clear selection** manage the
current filtered list. The count shows how many files will move. Rename is available
only for a single selected file; multiple files keep their original names.
Selected files move sequentially, stopping at the first error or cancellation.
Completed moves stay completed; remaining files stay selected for retry.
Moves preserve the source grid's scroll and the surrounding page position, bounded
by the remaining content, without rebuilding surviving thumbnails.

**Saved folders** (a collapsed disclosure under the destination) keeps a list of folder bookmarks across reloads. Use
**Add folder...** to pick any destination, or **Save this folder** while browsing
a project. Saved folders are rows in the tree's style: click a name to browse there
(reconnecting access if needed), or its send arrow to move straight into it without
choosing a destination root each time. The remove button deletes only the bookmark,
never the folder or its files. Saving the same folder twice updates its bookmark
rather than duplicating it. Numbered shortcuts still target the current subfolder
list, not saved destinations.

Bookmarks store directory handles in IndexedDB on this browser/origin, not file
contents. They are restored without opening folders or requesting permission.
On a later visit, Open or Move may prompt for read/write access; if access is
denied or the folder is missing, the operation reports an error and does not move
the source. Saved folders are not synced between browsers/devices and can be lost
if site data is cleared or evicted. Storage errors are shown explicitly, with a
retry button; ordinary folder browsing remains available.

Moves stream-copy the file, close the writer, and compare every byte in bounded
chunks before removing the source. They do not transcode or intentionally change
file contents, but filesystem timestamps/permissions are not preserved. Nothing is
overwritten: when the destination already has that name, the incoming file is saved
with a short random id before its extension (`photo.jpg` → `photo-k3f9x.jpg`), and
the result under the destination tree lists every rename. Undo restores the
original name and refuses rather than renames if that name has been taken since.
Transfer errors also show there.

This is not an atomic filesystem rename: large files need copy/verification time
and free disk space. Keep the tab open and do not change either folder from another
app during a move. The browser has no portable exclusive-create/transaction API,
so simultaneous external changes cannot be fully prevented. Cancellation and
copy/verification failures do not delete the source, but can leave an empty or
completed destination file. A source-removal error leaves the verified destination
copy and reports the error; check both folders before retrying.

Deletion bypasses the Recycle Bin; there is no automatic undo. The workspace
shows the last ten completed moves for this page session. Folder handles and the
current selection survive returning Home. Only saved destination bookmarks persist
across page reloads; choose the source folder again and re-enable permanent moves.
Navigating within the app is blocked during a move until it finishes or is
canceled; closing the tab warns while moving, but browsers cannot guarantee that
an interrupted operation will finish. Unsupported browsers show guidance rather
than substituting downloads for real file moves.

## Three ways to ship it

The exact same UI and logic build into **three targets** from one shared codebase:

1. **Standalone site** (`dist/`) — a normal static site you can host anywhere.
2. **Web component** (`dist-component/media-converter.js`) — a single,
   fully self-contained, shadow-DOM-isolated `<media-converter>` element you
   can drop into any page.
3. **GitHub Pages demo** (`dist-pages/index.html`) — same as the standalone
   site, but a single self-contained file with no separate JS/CSS assets.
   Built and deployed automatically by GitHub Actions on every push to `main`.

### Architecture

| File | Role |
|---|---|
| `src/toolkitTemplate.ts` | The UI markup (one shared HTML string). **Edit the UI here.** |
| `src/toolkitCore.ts` | Core behavior and the video workspace: `mountToolkit(root, { themeElement })`, scoped to whatever root it's given (a `Document` or a `ShadowRoot`). |
| `src/imageWorkflow.ts` | Image crop / redact / AI upscale / export workflow (also root-scoped). |
| `src/audioWorkflow.ts` | Audio workspace: waveform, Time Crop sections, transcode. |
| `src/sectionResults.ts` | Shared result list for joined / per-section exports (file naming with section labels, ZIP, per-section Play / Download rows), used by video and audio. |
| `src/audioFormats.ts`, `src/audioExtract.ts`, `src/sectionJoin.ts` | Shared audio output formats; extracting a video's audio track; joining trim sections. |
| `src/videoAudioPanel.ts`, `src/audioMix.ts` | Imported video audio controls, synchronized mix preview, and shared PCM mixing for preview/export. |
| `src/videoNarration.ts` | Microphone narration recording with edited-video playback, device preview, placement, and capture cleanup. |
| `src/captionTiming.ts` | Caption source-to-edited-timeline mapping shared by preview, subtitle downloads, and burn-in. |
| `src/voiceEnhance.ts` | Streaming voice-mastering chain (EQ, compressor, gate, loudness) used by the audio and video workspaces. |
| `src/neuralDenoise.ts` | AI noise reduction: Resemble denoiser (ONNX) with a JS STFT/ISTFT, run as a pre-pass. |
| `src/imageBatchWorkflow.ts`, `src/videoBatchWorkflow.ts`, `src/audioBatchWorkflow.ts`, `src/batchShared.ts` | Batch modes on a shared queue / thumbnail / ZIP engine (`src/zip.ts`), including the AI steps (upscale, background removal, Enhance Voice). |
| `src/videoSequence.ts` | Clip inspection, and the timeline's export: trimmed/letterboxed video joining with synchronized clip audio. |
| `src/fileOrganizer.ts`, `src/fileOrganizerWorkflow.ts` | Local folder browsing, media previews, project destinations, and collision-checked, byte-verified copy-before-delete moves. |
| `src/outputFolder.ts`, `src/outputFolderPanel.ts` | The optional **Save to** output folder: persisted handle + subfolder, `saveFile`/`saveFiles` with no-overwrite names and download fallback, interception of blob download links, and the per-column cards. |
| `src/folderWorkspace.ts` | The folder workspace's routing: entry points, continue links, opening files/batches/joins from the organizer, and docking the folder panel in the active workspace. |
| `src/folderPanelDock.ts` | Moves the folder panel between `[data-folder-panel-slot]` placeholders, so any workspace can host it by adding a slot. |
| `src/folderActions.ts` | The **Work on it** card: Edit / Batch convert / Join labels and states from the selection (`batchPlan()`). |
| `src/folderMemory.ts` | Remembers the last folder handle and subfolder path (IndexedDB + localStorage) and re-requests read access. |
| `src/uiFolderTree.ts` | `createFolderTree()`: lazy, keyboard-accessible file-explorer folder tree (`.ui-tree`). |
| `src/organizerDestinations.ts` | IndexedDB saved-folder bookmarks and user-initiated permission reconnection. |
| `src/videoThumbnail.ts` | Cancellable first-frame thumbnails shared by the organizer and video batch input, with native-player fallback for codecs unavailable to WebCodecs. |
| `src/screenCapture.ts` | Screen recording (Mediabunny MediaStream sources → MP4) and screenshots. |
| `src/cameraCapture.ts` | Camera-only recording: one camera + mic stream for the preview and the recording, CSS-cropped preview, Mediabunny crop transform for portrait / square. |
| `src/gifPanel.ts`, `src/gifExport.ts`, `src/gifEncode.ts` | Video → GIF: panel UI + presets + URL params; frame pulling (trim / crop / speed) and box downsampling; palette, frame differencing and GIF writing ([gifenc](https://github.com/mattdesl/gifenc), lazy-loaded). |
| `src/trimController.ts` | The audio editor's Time Crop: sections, time fields and stepping on the shared timeline. |
| `src/keptParts.ts` | The parts of the open video that scene detection or a transcript edit kept: playback that skips the rest, and what exports follow. |
| `src/cropEditor.ts` | The crop editor shared by the video, image and timeline workspaces. |
| `src/project.ts` | The project format: media files plus an ordered list of kept pieces (all on the timeline; older ones came from the video Time Crop it replaced), and its validation. |
| `src/projectStore.ts`, `src/projectAutosave.ts` | IndexedDB storage of the latest project with a link to or copy of its videos; saving timeline work and parts kept in the editor, and Resume / Discard on the start screen. |
| `src/timelineWorkflow.ts`, `src/timelineEdit.ts` | The timeline workspace, and its edits (split, trim, move…) with undo as plain functions on a list of pieces. |
| `src/timelineCaptions.ts`, `src/timelineCaptionPanel.ts` | Captions on the timeline: where each clip's captions fall (plain functions), and the panel, lane, preview and burn-in. |
| `src/timelineCrop.ts`, `src/timelineCropPanel.ts` | Cropping on the timeline: which part of a clip shows and where it lands in the frame (shared by preview and export), and the box and controls on the preview. |
| `src/timelineSound.ts`, `src/timelineSoundPanel.ts`, `src/timelineVoice.ts` | Sound on the timeline: added audio (placing, trimming, fades and the export mix as plain functions, and its card, lane and editor), and voice cleanup of each clip in the background. |
| `src/uiClipStrip.ts` | The row of clips that scrolls under a fixed playhead (UI kit). |
| `src/sequenceOutput.ts` | The timeline's output settings and export options. |
| `src/losslessCopy.ts` | Exporting cuts without re-encoding: finds the key frame each one can start at, checks that clips can be joined, and copies the encoded packets. |
| `src/timelinePlayer.ts` | Gapless playback of cuts from several videos on a canvas with a Web Audio clock, used by the timeline (and `prototypes/timeline.html`, which measures it). |
| `src/uiTimeline.ts`, `src/timelineBackgrounds.ts` | Shared timeline range editor and time fields (UI kit), and its filmstrip / waveform backgrounds. |
| `src/timelapse.ts`, `src/audioStretch.ts` | Speed change / time-lapse video process hook and pitch-preserving audio stretch. |
| `src/onnxRuntime.ts` | Shared ML runtime: lazy onnxruntime-web, WebGPU detection, model download + Cache API, session reuse. |
| `src/upscaler.ts`, `src/videoUpscale.ts` | Real-ESRGAN tiling upscaler, and its video process hook. |
| `src/ocr.ts`, `src/ocrPanel.ts` | PaddleOCR text detection and recognition (onnxruntime-web), and the image workspace's Extract Text card with the Text tool's line selection. |
| `src/backgroundRemoval.ts`, `src/videoBackground.ts`, `src/bgRemoveControls.ts` | AI background removal (ORMBG / MODNet via `@huggingface/transformers`, WebGPU with quantized CPU fallback) and background fill compositing; the per-frame video compositor and process hook (blur / color / image / transparent, matte smoothing); and the Remove Background card's wiring shared by four workspaces. |
| `src/frameInterpolation.ts` | RIFE interpolator and its video process hook. |
| `src/captionPanel.ts`, `src/transcribe.ts`, `src/captions.ts`, `src/captionEdit.ts` | Captions: panel UI + player preview + caption editor; Whisper word-timestamp transcription ([transformers.js](https://github.com/huggingface/transformers.js), lazy-loaded); caption grouping, highlight-style drawing, .srt / .vtt, and the burn-in video process hook; pure edit operations (text with word-timing alignment, split, merge, retime, add, delete). |
| `src/captionEditor.ts`, `src/captionStyle.ts` | The editor for one caption (text, timing, split, merge) and the caption look controls, shared by Captions and the timeline. |
| `src/sceneDetect.ts`, `src/scenePanel.ts` | Scene (shot) detection from thumbnail-size frames (color histogram + RGB difference against a moving average), and its panel: scene list, keep scenes, clip downloads. |
| `src/subjectTracking.ts`, `src/personDetector.ts`, `src/followPanel.ts` | Follow a person: shots, per-person tracks and the smoothed crop path; the lazy MediaPipe person detector; and its controls in the Crop panel. |
| `src/transcriptEdit.ts`, `src/transcriptEditPanel.ts` | Edit by transcript: loudness envelope and adaptive pause detection, trimming Whisper's word times to the actual sound (`fitWordsToSpeech()`), filler matching, cut words/pauses to the parts to keep; and its panel (transcript document, selection, cut/restore, undo). |
| `src/privacy.ts` | Privacy pass: the shared "Remove metadata" setting, Mediabunny `tags` options, and metadata scanning (JPEG/PNG/WebP EXIF, GPS, XMP, IPTC; container tags). |
| `src/shared.ts` | Formatters, quality maps, codec/format helpers, image decoding (incl. HEIC). |
| `src/style.css`, `src/ui-kit.css` | Styles (imports Pico CSS and the shared `.ui-*` component kit). |
| `src/uiKit.ts` | Small DOM and SVG icon helpers (`uiButton`, `uiHint`, `uiIcon`) paired with `src/ui-kit.css`. |
| `src/main.ts` | **Standalone entry** — injects the markup into the page, mounts on `document`. |
| `src/component.ts` | **Web-component entry** — defines `<media-converter>`, mounts inside a shadow root with Pico's `:root` tokens rescoped to `:host`. |

Because the core queries a passed-in `root` and both `Document` and `ShadowRoot`
implement `getElementById`, the identical wiring runs in both targets.

### Theme and density

The shared `src/style.css` overrides Pico's variables for a compact 16px base
(at the browser's default font size), reduced control padding, and tighter panel
spacing. Change `--primary-color` to retheme primary buttons, links, focus rings,
sliders, and progress indicators; light/dark variants are derived with `color-mix()`.
Secondary and contrast colors retain Pico's defaults.

Use the optional `small` attribute on a container for extra-compact text inputs,
selects, buttons, and textareas. It preserves select arrows and textarea height,
and does not shrink checkboxes, radios, file inputs, or range sliders.

### UI kit

Shared controls live in `src/ui-kit.css` (imported by `src/style.css`, so they
work identically in both the standalone page and `<media-converter>`'s shadow
root) and `src/uiKit.ts`. New controls and workspaces should use these classes
and helpers rather than adding one-off styles:

- `.ui-field-label`, `.ui-section-title`, `.ui-hint` — form labels, divided headings, muted helper copy
  (`.ui-hint` respects `hidden`, so a hint can be toggled with the attribute).
- `.ui-segmented` + `.ui-segmented-item` (optional `data-tone="danger"`) — segmented button (`aria-pressed`) or radio groups.
- `.ui-toolbar` (`.ui-toolbar--compact`), `.ui-btn-sm` — evenly spaced button rows and compact buttons (buttons with `hidden` take no space). Add
  `.ui-toolbar--touch` for buttons used over and over while editing: 44 px on touch screens.
- `.ui-list` / `.ui-list-row` — the one list-of-rows pattern: bordered rows (`.is-active` for the selected
  one, theme-token highlight) with a growing `.ui-list-main` (a select button, a checkbox label or text),
  `.ui-list-text` (title + muted detail), `.ui-list-name` (truncating name), `.ui-list-meta` and
  `.ui-list-actions` (pushed to the end, wraps under the main area when narrow). `.ui-list--scroll` caps the
  height, `.ui-list--compact` tightens rows. Used by Time Crop sections, scene detection, per-section
  results and the batch queues / audio batch file list.
- `uiSortable(list, onMove)` with `uiDragHandle()` / `.ui-drag-handle` — reorder a list's rows by their grip
  with mouse, touch or arrow keys (Escape cancels a drag); also give rows Move up / Move down buttons.
  `.ui-list-thumb` is a small video frame at the start of a row. No workspace uses these right now.
- `.ui-btn-block` — a button that fills its row.
- `.ui-btn-lg` — the final action of a flow (the Download button after converting, with the `download` icon);
  `.ui-cluster` — a wrapping inline row for an action and what goes with it (e.g. the output size).
- `input.ui-input-sm` — a compact text input sized to sit beside `.ui-btn-sm` in dense rows (Time Crop section labels).
- `.ui-callout` (`--warn`, `--danger`, `--success`) — left-accented notice banners.
- `.ui-tag`: small non-interactive label after a name, e.g. **AI** on a start-screen feature.
- `.ui-path`, `.ui-chip-list` / `.ui-chip`, `.ui-switch`, `details.ui-disclosure`, `.ui-stack`.
- `createFolderTree()` (`src/uiFolderTree.ts`) with `.ui-tree` — an explorer-style folder tree (chevrons,
  📁 / 📂, indented rows) that loads folders as they open and picks one at any depth; ARIA tree with arrow
  keys, Home / End, Enter. Hidden (dot) folders are skipped. `onSelect` also hands back the directory
  handles from the root down. Used by Save to and the folder workspace. Put it in a
  `.ui-tree-frame` for the bordered, scrolling box. Options: `rowAction` puts a button at the
  end of each row (`.ui-tree-action`, e.g. the organizer's send arrows; only the focused row's
  is a tab stop, and its clicks don't pick the folder), `trailer` keeps a row last under the
  selected folder (`.ui-tree-trailer`, e.g. New folder), `onLoad` runs when subfolders load,
  and `children(path)` lists loaded subfolders (hide an `item` to filter it). `.ui-tree-key`
  shows a shortcut number beside a row action, `.ui-tree-row-button` is a quieter row button
  (e.g. remove), and `button.ui-tree-name` makes the name clickable in a flat list of
  `.ui-tree-row`s (the organizer's Saved folders).
- `uiToast(root, message, { tone })` with `.ui-toast` (`--success`, `--warn`) — short corner notices, e.g.
  save confirmations; announced politely and dismissed after a few seconds.
- `uiSwitchGroup()` / `uiSwitch()` (`src/uiKit.ts`) with `.ui-switch-group` — the one pattern for every
  toggleable tool: a styled `.ui-switch`, then a `.ui-switch-body` with the tool's settings, shown only
  while the switch is on. The hiding is CSS (`:has()`), so it follows code that sets `.checked`; don't
  toggle the body's display in JS. `/tests/uiSwitch.html` checks every group in the app.
- `uiStatus(label = "On")` with `.ui-status`: a badge at the end of a collapsible card's `<summary>`, shown only
  while something inside is on, so it's visible with the card closed. `configCard()` adds it to every settings
  panel (`status` changes its text). It follows any `.ui-switch-group` switch in the card plus controls or
  `<option>`s marked `data-marks-on`, in CSS; `data-idle` on the card hides it while a switch is on but has
  nothing to do yet (a full-frame crop, no captions).
- `.ui-checkerboard` — checkerboard behind media that may be transparent (cutouts, background previews).
- `src/uiKit.ts` — `uiButton()`, `uiHint()`, and `uiIcon()` (with `.ui-icon` crisp stroke SVGs) DOM builders.
  Icons include `person` (Follow a person), `shield` (privacy notice), `scenes` (scene detection), `transcript` (edit by
  transcript), `text-scan` (OCR and the Text tool), `camera` (Export Frame), `close` (remove / dismiss), `arrow-right` (the organizer's send arrows), `arrow-left` (Back to folder), `check` (confirm, e.g. create a folder), `copy`, `play` / `pause` (play toggles, e.g. Time Crop's section transport) and `download`; the gallery lists them all.
  Panel and action icons replace emoji throughout: `scissors`, `crop`, `resize`, `format`, `compress`, `rotate`,
  `sparkles` (AI interpolation), `speed`, `music`, `volume`, `captions`, `waveform`, `film` (GIF), `code`,
  `upscale`, `phone` (Social Format), `terminal` (console), `mic`, `screen`, `record` / `stop`, `zap` (the
  Convert / Process buttons) and `alert`. A button, link-button or heading that starts with a `uiIcon()` lays
  out icon + text with a gap on its own (a zero-specificity rule, so components keep their own display);
  emoji stay only in log lines and the 📁 / 📂 folder labels.
- `createTimeline()` (`src/uiTimeline.ts`) with `.ui-timeline` — the shared trim / range editor used by
  audio trim, Add Audio and the caption editor: a track with a filmstrip or waveform background
  (`loadFilmstrip()` / `waveformPaint()` in `src/timelineBackgrounds.ts`), kept ranges with grips and a
  draggable body, dimmed gaps, a playhead with scrubbing (press the empty track, the ruler, or drag the playhead's cap; `playhead: false` to turn off; `scrubbable: false` keeps a read-only
  playhead, as in narration recording progress), a ruler, and
  a drag bubble. The playhead's cap is sized by `--ui-timeline-cap` (20 px, 28 px on touch screens). Holding Shift while dragging (or dragging down on touch) slows a grip, range or scrub drag
  8× (finer than a frame per pixel on short clips; on long ones at most 50× slower); press or release
  it mid-drag. The active range draws above its neighbors and its grips have a wider outer hit area, so
  they stay easy to grab where ranges touch; grips and the playhead are
  keyboard sliders (arrows, Shift+arrows = 1 s, PageUp/PageDown = 10 s, Home/End).
  Ctrl/⌘ + wheel (or pinch) zooms around the pointer and horizontal / Shift wheel pans;
  `zoomBy()`, `setView()` / `getView()` and `onViewChange` drive it from code (trim adds zoom
  buttons and follows the playhead). `.ui-timeline-controls` lays out Start / transport / End
  under it (labels move above their fields when it's under 360 px). The caption editor uses one to retime the selected caption among its neighbours.
- `src/fineDrag.ts` — the shared "Shift slows a drag" rule (8×; on touch, drag down then sideways). Give every
  new draggable handle it: add up `dx * fineDragRate(dragFineness(event, startY))` instead of following the
  pointer's position, so pressing Shift midway doesn't jump. Used by the timeline, clip strip and sliders;
  the crop editor's Shift moves one source pixel per screen pixel instead. Reordering has nothing to slow.
- `createClipStrip()` (`src/uiClipStrip.ts`) with `.ui-clip-strip` — clips in a row that scroll under a
  fixed center playhead: scroll or drag to scrub, tap to go to a clip, grips on the current clip to trim
  (also arrow keys), hold and drag to reorder, pinch or Ctrl/⌘ + wheel to zoom. It holds no media or edit
  state: react to its callbacks and pass the result to `setClips()`. `setLane(name, items, picked)` shows
  timed items (`.ui-clip-lane`) under the clips, with grips on the picked one; each lane is set up in the `lanes`
  option. Items that overlap get a `row`, a `wave` draws an outline behind the text, and a lane with `onMove` lets its
  items be held and dragged. `setLaneCurrent(name, index)` marks the item at the playhead. Used by the timeline workspace, with a lane for captions and one for added audio.
- `bindTimeField(input, { onCommit })` with `.ui-time-field` / `.ui-time-label` — a compact `m:ss.cc`
  text field that also accepts seconds; `formatTimecode()` / `parseTimecode()`; `setSecondsField()`
  feeds timeline edits into existing `<input type="number">` second fields.
- `uiRangeField()` with `.ui-range` — a slider with its label and value chip on one line, a filled
  track, and optional end labels (`scale`). `format: "{v} px"` keeps the chip current; call
  `uiBindRanges(root)` once so fills and chips also follow values set from code. A `.ui-hint` right after
  the field sits snug under it, for describing the current value (Scene Detection's sensitivity).
  Shift slows a mouse drag.
- `uiNumberField()` with `.ui-number-field` / `.ui-input-unit` — a number box with its unit
  (`s`, `px`, `MB`) shown inside the field.
- `uiProgressStart(region, bar)` / `uiProgressEnd(region)` with `.ui-progress-region` — marks a
  long task's output region `aria-busy` (without Pico's inline spinner) and keeps the
  `<progress>` indeterminate until the first progress update.

Settings panels are built with `configCard()` (a collapsible `details.config-card`; pass `icon` for the
header's stroke icon, never an emoji in the title). Templates keep no inline styles except the
`display: none` state that scripts toggle: spacing and layout live in classes (`.ui-*` in the kit, workspace
layout pieces such as `.grid--center`, `.panel-subsection`, `.result-block` and `.output-section` in
`src/style.css`), and colors come from Pico tokens (`--pico-primary-background`, `--pico-ins-color`,
`--pico-del-color`), not literals
and `consoleCard()` from `src/templates/sharedCards.ts` (which also has `whisperSettings()`, the
Whisper model + language selects used by every transcription panel, and the AI cards shared by
single-file and batch workspaces: `upscaleCard()`, `bgRemoveCard()` (wired by
`bindBgRemoveControls()` in `src/bgRemoveControls.ts`) and `enhanceVoiceCard()`, plus the controls
video and audio share so each exists once: `audioOutputCard()` for the audio and audio-batch output settings, and
`captionStyleFields()` for Captions and the timeline); each workspace's markup
lives in its own fragment under `src/templates/`, composed by `src/toolkitTemplate.ts`.
Output-size estimates share `src/sizeEstimate.ts`.

## Develop

```bash
npm install
npm run dev        # Vite dev server for the standalone site
```

With the dev server running, open `/tests/audioMix.html` to run the browser
regression tests for mixing, trim/offset/fades, section/speed timing, and validation.
These tests use generated PCM audio and do not request microphone access.
Open `/tests/narration.html` and click **Run narration tests** to check recording,
edited playback timing, microphone cleanup, cancellation, and permission errors.
It substitutes synthetic microphone audio and never requests real device access.
Open `/tests/captionSources.html` to check caption source routing, trim/offset and
section/speed timing, subtitle files, burn-in, editing, the list following the playhead, and stale-result cancellation.
It uses deterministic transcripts instead of downloading Whisper models, plus real
PCM resampling and frame drawing.
Open `/tests/imageRotation.html` to check image rotation, output sizes, crop, and
redaction against generated image pixels.
Open `/tests/backgroundRemoval.html` to check background fill compositing and
background-removal format/UI guards.
Open `/tests/ocr.html` to check OCR on a generated screenshot with the real models
(downloads ~12.5 MB): every line read, reading order, and click / drag / Shift
selection with the Text tool.
Open `/tests/videoSequence.html` for generated-video joining tests: clip order,
sections, exact cut duration, letterboxing, normalized PCM/silent audio and cancellation. VP8 encoding/decoding is required; MP4/H.264 is
also tested when encoding is available. Compressed AAC/Opus export depends on
browser support/policy; the audio regressions use lossless PCM instead.
Open `/tests/projectAutosave.html` for backup and recovery: what is saved and when,
resuming, links and copies, a missing or wrong video, two tabs, and full or failing storage
(in its own test database), plus work saved by the old video Time Crop.
Open `/tests/timeline.html` for the timeline: edits and undo, scrubbing, playback across cuts,
backup and resume with several clips (including missing ones), export order, and the trips to
the editor and Batch.
Open `/tests/losslessCopy.html` for exporting without re-encoding and one file per clip: where copies start, the original
frames byte for byte, sound, clips that can't be joined, canceling, file names, sizes and the saved switches.
Open `/tests/timelineCaptions.html` for captions on the timeline: following cuts, transcribing (with made-up
transcripts), the lane and editor, preview, burn-in, backup, and the trip to the editor.
Open `/tests/timelineCrop.html` for cropping on the timeline: shapes and bars, the box, each clip's own crop in playback and
in the exported pixels (also for video stored on its side), undo, and backup.
Open `/tests/timelineSound.html` for sound on the timeline: placing and trimming added audio, the exact mix, playback
measured at the audio output, the exported tones, voice cleanup (without the AI model), and backup with a missing audio file.
Open `/tests/cameraCapture.html` for single- and dual-camera recording and
fallback tests using generated canvas streams, without opening real cameras.
Keep the page visible while recording.
Open `/tests/fileOrganizer.html` for safe-move and organizer UI regressions:
real streamed copies and byte verification, collision handling, cancellation,
write/removal failures, source changes, project navigation, keyboard shortcuts,
preview cleanup, generated-video thumbnails/cancellation, hover playback/cleanup,
thumbnail sizing, IndexedDB destination
bookmarks, permission denial, and storage error recovery. These tests use
uniquely named private browser-storage folders/databases, remove them afterward, and never
open or modify user-selected folders. Keep the organizer test page visible;
browsers pause background video playback, so these tests wait for a visible tab.
Open `/tests/socialFormat.html` for social-format geometry, letterbox drawing
(solid and blurred), the video frame hook, and image crop-to-fill / fit exports.
Open `/tests/socialVideo.html` to mount the full toolkit and export a generated
VP8 clip in each social mode (fill, fit over a color, fit over a blur).
Open `/tests/videoBackground.html` for video background removal with a stand-in
matting model: each background (blur, color, image, transparent), the small matte
copy and its smoothing, the frame hook, a transparent WebM + VP9 export read back
with alpha, and the card's warnings.
Open `/tests/aiBatch.html` for AI batch mode: Enhance Voice across audio and video
batches, and the background-removal cards' format checks in the batch workspaces.
Open `/tests/audioBatch.html` to drop generated WAV files through the real file
input and check routing, length probing, the size estimate, and shared settings.
Open `/tests/followPerson.html` for Follow a person: tracks, camera path, pins and cuts on
made-up detections, then the real model (downloads about 20 MB) on a generated clip through
preview, social, trimmed + resized and GIF exports.
Open `/tests/cropEditor.html` for the crop loupe: zoom and drag speed with and without Shift.

Open `/tests/uiTimeline.html` for the timeline component: timecode parsing, pointer
editing (grips, moving a range, clamping, Shift fine drag), scrubbing and range
selection, keyboard sliders, time fields, and the audio trim panel in the full toolkit.
Open `/tests/sceneDetect.html` for the cut detector (spikes vs. steady and fast-moving
footage, shortest scene) and a full-toolkit run on a generated three-scene clip:
detection, keeping scenes (playback, one file or several, opening them on the timeline), single-scene clip downloads, the
per-scene Keep only this / Download buttons, and the sensitivity scale (presets kept, levels past Very high).
Open `/tests/transcriptEdit.html` for edit by transcript: pause detection on generated
audio, filler and sentence matching, cut words/pauses to kept sections with padding, and
the panel (click/Shift/double-click selection, Delete, undo, settings, sharing with Captions).
Open `/tests/privacy.html` for image metadata scanning (JPEG EXIF + GPS, PNG text,
clean canvas output) and a tagged video exported with metadata removed and kept.
Open `/tests/outputFolder.html` for the Save to folder (uses the browser's private
origin storage, never your disk): a card in every output column, lazy tree, keyboard
selection, synced subfolder, intercepted download links, no-overwrite names, new
folder, missing-subfolder fallback, and Stop using folder.
Open `/tests/folderWorkspace.html` for the folder workspace (private origin storage, never
your disk): Choose folder (read-only), Edit and double-click with the docked panel and marks,
exports saved into the open destination folder and changed from the Save to card,
returning to the folder from the docked panel, batch convert, join, releasing the panel when
other files are opened, the collapse toggle, reopening the remembered subfolder, and dropping
a folder on the Convert card.
Open `/tests/uiKit.html` for a live gallery of all shared `.ui-*` components in
dark and light themes.

## Build

```bash
npm run build            # -> dist/            standalone static site
npm run build:component  # -> dist-component/  single-file web component
npm run build:pages      # -> dist-pages/      single-file index.html for GitHub Pages
npm run build:all        # build + build:component + build:pages
```

The standalone build uses a **relative base** (`./assets/...`), so `dist/` works
from any host or subpath (GitHub Pages project pages, Vercel, a nested folder,
etc.) with no config change.

### Updating the GitHub Pages demo

The live demo at https://cacheflowe.github.io/media-converter/ is deployed by
[.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) on
every push to `main` (or manually via **Actions → Deploy to GitHub Pages → Run
workflow**). Nothing built needs to be committed.

The workflow runs `npm run build:pages` (inlines all JS/CSS into one
`index.html`) and `npm run build:component`, then publishes `index.html`,
`component-demo.html`, and `dist-component/` — so the
component demo also works at `/component-demo.html`.

To preview the Pages build locally:

```bash
npm run build:pages   # then open dist-pages/index.html
```

## Export as GIF

Open **🎞️ Export as GIF** in the video workspace. It follows your cuts, crop box
and speed settings above it (not RIFE or AI upscale). Frames are decoded by Mediabunny, shrunk
with an **area-average (box) filter** (every source pixel that falls in an output pixel is
averaged, so small output doesn't alias or shimmer), resampled to the GIF frame rate, quantized
to **one global palette** for the whole clip, and encoded with [gifenc](https://github.com/mattdesl/gifenc) (MIT).
Pixels that haven't changed since the previous frame become transparent (disposal 1), and a frame
where nothing changed is dropped and its time added to the previous frame's delay (GIF delays are
10 ms units; the rounding remainder is carried forward so the total stays exact, and no delay is
under 20 ms because browsers clamp shorter ones).

Controls: preset (Tiny 320 px/10 fps/64 colors, Balanced 480/12/128, Sharp 640/15/256), width,
height (blank = follow the aspect), frame rate (1–50), palette size, center-crop vs stretch when the
shape differs, an optional size budget, a **change tolerance** slider, transparent unchanged pixels,
ordered-Bayer dithering (off by default), a contrast/saturation boost (off), and loop. **Estimate
size** encodes the first ~1.5 s and extrapolates. The result shows size (against the budget),
frames kept/merged, duration, and a real-size plus enlarged (nearest-neighbor) preview.

**Downsampling** is *Area average* by default. *Nearest (pixel-exact)* instead samples the center
of each source block, with no scaling beforehand, so art made of whole pixel blocks (say a 32×32
animation shown at 10×) comes back exactly, with no blended edges. For it to line up, the crop
should cover whole blocks (draw a crop box in the Crop panel if the video has borders).

### LED panel preset (32×32 / 64×32)

For HUB75 LED signs that play GIFs from flash (e.g. an ESP32 using bitbank2's AnimatedGIF).
The preset: exact **32×32** output (**64×32** has its own entry; width/height are editable) with a
centered crop to that shape (draw a crop box in the Crop panel first to choose the region), box
downsampling, **no dithering**, a single ≤256-color global palette with a reserved transparent
index, merged unchanged frames, 20 fps by default, a **1.2 MB budget** with a warning when exceeded,
and a GIF89a file with the NETSCAPE2.0 loop extension (loop forever), disposal method 1 and
a single global color table.

### URL parameters

A host page can link straight into the panel with hash parameters; they're applied once a video is
loaded (or immediately if one already is), and the GIF panel opens and scrolls into view.

| Parameter | Meaning |
|---|---|
| `gif-preset` | `tiny`, `balanced`, `sharp`, `led32`, `led64x32` |
| `gif-width`, `gif-height` | Output size in pixels (override the preset) |
| `gif-fps` | Frame rate, 1–50 |
| `gif-colors` | Palette size: 16, 32, 64, 128, 256 |
| `gif-tolerance` | Change tolerance, 0–40 |
| `gif-resample` | `area` (default) or `nearest` (pixel-exact) |
| `gif-dither` | `1` / `0` |
| `gif-budget` | Size budget in MB (`0` = none) |

Example: `https://cacheflowe.github.io/media-converter/#gif-preset=led32`, or
`#gif-preset=led64x32&gif-fps=25`.

## AI upscale

The image and video workspaces can upscale 2x with Real-ESRGAN, run locally via
[onnxruntime-web](https://onnxruntime.ai/docs/tutorials/web/) on **WebGPU**
(falls back to a much slower CPU path when WebGPU is unavailable). Everything
loads on first use, so it costs nothing until someone enables it:

| Option | Model | Download |
|---|---|---|
| Quality | `RealESRGAN_x2plus` — [SceneWorks/real-esrgan-onnx](https://huggingface.co/SceneWorks/real-esrgan-onnx) | 67 MB |
| Fast | `realesr-general-x4v3`, 4x → resampled to 2x — [xrds/realesrgan-x4v3-fixed](https://huggingface.co/xrds/realesrgan-x4v3-fixed) | 5 MB |

- Model files are fetched from Hugging Face (pinned to a commit) and cached
  with the Cache API, so they download once per browser.
- ORT's ~27 MB WASM runtime is loaded from jsDelivr (pinned to the installed
  `onnxruntime-web` version) rather than bundled — `vite.config.ts` aliases
  `onnxruntime-web/webgpu` to the non-bundled entry so the builds stay small.
- Images are processed in 256 px tiles with a 16 px overlap that's discarded,
  so there are no seams; transparency is carried over separately.
- Image pipeline order: crop → redaction → AI upscale → resize.
- **Video**: every frame is upscaled in a Mediabunny `process` hook
  ([src/videoUpscale.ts](src/videoUpscale.ts)) that wraps the rest of the frame
  pipeline (time-lapse, frame blending, section joins). Mediabunny runs `process`
  after its own resize, so with upscale on the resize is done in the hook instead,
  keeping the order crop → AI upscale → resize. Expect well below real time — on
  a desktop GPU a 640×800 frame takes ~0.4 s (Fast) or ~1.3 s (Quality).
- **Batch**: the image and video batches offer the same upscale; with a size cap,
  frames are upscaled first and then fitted under it.

See [src/upscaler.ts](src/upscaler.ts).

## Follow a person

People are found with [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector)'s
Object Detector (EfficientDet-Lite0, limited to "person"), about eight times a second on
a small copy of the video. It runs locally on the GPU, or the CPU if that fails. On first
use it downloads the 7 MB model (kept in the Cache API) from Google's model storage and
the ~10 MB WASM runtime from jsDelivr.

- `@mediapipe/tasks-vision` is pinned to **0.10.35**. Versions from 1.0 send usage metrics
  to Google with no public way to turn them off, which this app's privacy promise rules
  out. `npm run update-libs` skips it; check for that before updating it by hand, and
  change `MEDIAPIPE_VERSION` in `src/personDetector.ts` along with it.
- Only the box's position is automatic. Its size is yours, or the social format's.

See [src/subjectTracking.ts](src/subjectTracking.ts).

## Extract text (OCR)

The image workspace's **Extract Text (OCR)** card reads text with PaddleOCR's
PP-OCRv5 mobile models on the same shared onnxruntime-web runtime (WebGPU, with a
CPU fallback). Both models load on first use and are cached:

| Step | Model | Download |
|---|---|---|
| Find text lines | PP-OCRv5 mobile detection — [webnn/PP-OCRv5-ONNX](https://huggingface.co/webnn/PP-OCRv5-ONNX) | 4.7 MB |
| Read each line | `en_PP-OCRv5_mobile_rec` + dictionary — [monkt/paddleocr-onnx](https://huggingface.co/monkt/paddleocr-onnx) | 7.8 MB |

- Built for screenshots and scans: line boxes are axis-aligned, so strongly
  tilted text in photos may be missed. Recognition is tuned for English.
- OCR reads the image as displayed (after rotation, before crop or redaction).
  Rotating clears the results.
- Copied text keeps rows on separate lines; boxes on one row are joined by a
  space, or a tab across a wide gap so columns paste into spreadsheets.
- A 1000×600 screenshot takes about 4 s on a desktop GPU, including the first
  model download and setup.

See [src/ocr.ts](src/ocr.ts) and [src/ocrPanel.ts](src/ocrPanel.ts).

## AI frame interpolation (RIFE)

The **✨ AI Frame Interpolation (RIFE)** panel synthesizes in-between frames
with [RIFE](https://github.com/hzwer/Practical-RIFE) 4.9 (MIT). It shows the
detected source frame rate and takes two settings — **playback speed** and
**output frame rate** — with a live summary of how many frames RIFE will add:

- **Smoother**: same speed, higher frame rate (e.g. 30 → 60 fps).
- **Slow motion**: same frame rate, slowed down (e.g. 60 fps at 0.5×).

Enabling it picks a sensible default for the source (Smoother below 50 fps,
Slow motion at 50 fps and up). RIFE owns frame timing while it's on, so the
Speed & Frame Rate panel is hidden; slow-motion audio reuses the same
keep-pitch / pitch / remove handling as the speed change.

- Model: `rife49_ensemble_True_scale_1_sim.onnx` from
  [yuvraj108c/rife-onnx](https://huggingface.co/yuvraj108c/rife-onnx) (21 MB),
  loaded and cached through the same shared runtime as AI upscale
  ([src/onnxRuntime.ts](src/onnxRuntime.ts)).
- Frames are padded to a multiple of 64 (edge-extended) and run whole — no tiling.
  ~60 ms per synthesized 640×832 frame on a desktop GPU.
- Hard scene cuts are detected (mean frame difference) and fall back to the
  nearest real frame rather than morphing between shots.
- Composes with AI upscale: interpolation runs first, then every output frame
  is upscaled.

See [src/frameInterpolation.ts](src/frameInterpolation.ts).

## Embedding the web component

After `npm run build:component`, copy the contents of `dist-component/` to your
site (`media-converter.js` plus its lazily loaded chunks — `heic-to-*.js` is only
fetched when a HEIC image is opened, `ort.webgpu.min-*.js` only when AI upscale
or interpolation runs) and add:

```html
<script type="module" src="/path/to/media-converter.js"></script>

<media-converter></media-converter>
```

That's it. The component:

- Is **style-isolated in both directions** via shadow DOM — the host page's CSS
  can't leak in, and Pico can't leak out.
- Bundles MediaBunny, Pico, and all CSS into `media-converter.js`; the HEIC
  decoder and ML runtime are separate chunks fetched only when used. No build
  step on the host side.
- Is **responsive to its own width** (CSS container queries), so it lays out
  correctly even inside a narrow host column.
- Accepts an optional initial theme: `<media-converter theme="light">`
  (the saved/OS preference then takes over).
- Shows only its own messages in its diagnostics panel. Add the
  `capture-console` attribute (`<media-converter capture-console>`) to also mirror
  every `console.log/warn/error` on the page, including library warnings.
- Doesn't store the visitor's work. Add the `autosave` attribute to back up video cuts and
  timeline edits, with a copy of the video, in the host site's browser storage.
- Also registers a deprecated `<mediabunny-toolkit>` alias for backwards
  compatibility.

See `component-demo.html` for a working example that embeds the component in a
deliberately clashing host page to demonstrate the isolation.

> **Note:** the app logs through `src/logger.ts`, which writes to the real console
> and to every mounted instance's diagnostics panel (capped at 500 lines). It does
> not patch the global `console` unless `capture-console` is set (the standalone
> site turns this on, since it owns the page).

## Layout

Once media is loaded, the UI is a three-column workflow with numbered headings,
collapsing gracefully as the component narrows:

**1 Input** (preview + metadata) → **2 Conversion Settings** (collapsible
panels) → **3 Output** (render button, size estimate, progress, download, and
the collapsible diagnostics console).

## Browser support & network use

- **WebCodecs** is required for video/audio work. Current Chromium browsers
  (Chrome, Edge) have the most complete codec support; Safari and Firefox work
  with the codecs they expose (the codec menus only list what the browser can
  encode).
- **WebGPU** powers AI upscale, RIFE and OCR. Without it they fall back to the CPU and
  are slower (the UI warns about this for upscale and RIFE).
- **Screen capture** needs `getDisplayMedia` (desktop browsers); the panel hides
  itself where it's unavailable. **Camera recording** only needs `getUserMedia`,
  so it's the way to record on a phone.
- **Network**: your media never leaves the browser. The only requests beyond the
  page itself are on-demand downloads — the onnxruntime-web WASM runtime from
  jsDelivr and the AI models from Hugging Face (both pinned, and models are
  cached after the first use). The one exception is the voice-denoise model
  ([skeskinen/resemble-denoise-onnx-inference](https://github.com/skeskinen/resemble-denoise-onnx-inference),
  MIT, ~43 MB), which comes from GitHub, pinned to a commit.

---

## Roadmap

Planned work and completed milestones are tracked in [TODO.md](TODO.md).

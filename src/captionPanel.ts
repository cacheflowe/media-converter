// UI wiring for the "Captions" panel in the video workspace: transcribe with
// Whisper, list and edit the captions (click one to jump there and edit it),
// download subtitles, and preview the burned-in style over the player. The work
// is done in transcribe.ts (speech-to-text), captions.ts (grouping, drawing,
// export hook) and captionEdit.ts (edits); this module only reads the page's
// controls and the workspace state it needs through `deps`.

import { logger } from "./logger";
import type { Input } from "mediabunny";
import {
  drawCaption,
  findCue,
  groupCaptions,
  HIGHLIGHT_COLORS,
  toSrt,
  toVtt,
  type CaptionCue,
  type CaptionStyle,
} from "./captions";
import {
  cueBounds,
  deleteCue,
  insertCue,
  mergeWithNext,
  retimeCue,
  setCueText,
  shiftAll,
  splitCue,
  tokenize,
} from "./captionEdit";
import type { ToolkitRoot } from "./toolkitCore";
import { sourceTimeToMixTime } from "./audioMix";
import { bindTimeField, createTimeline } from "./uiTimeline";
import { uiIcon } from "./uiKit";
import {
  captionsForOutput,
  captionTimeToSourceTime,
  sourceTimeToCaptionTime,
  type AddedCaptionAudio,
  type CaptionTimeline,
} from "./captionTiming";
import { transcribeAudioBuffer, transcribeTrack, type CaptionWord, type TranscriptionOptions, type WhisperModelId } from "./transcribe";
import { loudnessEnvelope } from "./transcriptEdit";
import { saveFile } from "./outputFolder";

export interface CaptionPanelDeps {
  getInput(): Input | null;
  getFileName(): string | null;
  getTimeline(): CaptionTimeline | null;
  getAddedAudio(): AddedCaptionAudio | null;
  isAddedAudioBusy(): boolean;
  /** The source player; the caption preview is drawn over it. */
  video: HTMLVideoElement;
  /**
   * The part of the source frame the export keeps (the crop box, or the whole
   * frame) and the whole frame's size, in source pixels. Null with no video.
   */
  getFrame(): { region: { x: number; y: number; width: number; height: number }; width: number; height: number } | null;
  /** A new transcript of the original soundtrack (for Edit by Transcript), with its loudness per 10 ms. */
  onTranscribed?(words: CaptionWord[], levels: Float32Array | null): void;
}

const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export function createCaptionPanel(
  root: ToolkitRoot,
  deps: CaptionPanelDeps,
  transcription = { track: transcribeTrack, buffer: transcribeAudioBuffer },
) {
  const get = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id);
    if (!el) throw new Error(`DOM element not found: #${id}`);
    return el as T;
  };
  const modelSelect = get<HTMLSelectElement>("caption-model");
  const sourceSelect = get<HTMLSelectElement>("caption-source");
  const sourceHint = get<HTMLElement>("caption-source-hint");
  const addedOption = sourceSelect.querySelector<HTMLOptionElement>('option[value="added"]')!;
  const languageSelect = get<HTMLSelectElement>("caption-language");
  const transcribeBtn = get<HTMLButtonElement>("caption-transcribe");
  const cancelBtn = get<HTMLButtonElement>("caption-cancel");
  const progress = get<HTMLProgressElement>("caption-progress");
  const status = get<HTMLElement>("caption-status");
  const results = get<HTMLElement>("caption-results");
  const burn = get<HTMLInputElement>("caption-burn");
  const position = get<HTMLSelectElement>("caption-position");
  const size = get<HTMLSelectElement>("caption-size");
  const color = get<HTMLSelectElement>("caption-color");
  const uppercase = get<HTMLInputElement>("caption-uppercase");
  const summary = get<HTMLElement>("caption-summary");
  const srtBtn = get<HTMLButtonElement>("caption-download-srt");
  const vttBtn = get<HTMLButtonElement>("caption-download-vtt");
  const list = get<HTMLOListElement>("caption-list");
  const undoBtn = get<HTMLButtonElement>("caption-undo");
  const addBtn = get<HTMLButtonElement>("caption-add");
  const resetBtn = get<HTMLButtonElement>("caption-reset");
  const shiftEarlierBtn = get<HTMLButtonElement>("caption-shift-earlier");
  const shiftLaterBtn = get<HTMLButtonElement>("caption-shift-later");
  const shiftValue = get<HTMLElement>("caption-shift-value");
  const { video } = deps;

  // The transcript as Whisper returned it, and the captions as edited
  let words: CaptionWord[] = [];
  let cues: CaptionCue[] = [];
  // Earlier caption lists, for undo (edits never mutate a list)
  let history: CaptionCue[][] = [];
  // The caption open in the editor, or -1
  let selected = -1;
  let running = false;
  let cancelRequested = false;
  // Bumped when a new video loads, so a transcription of the old one is dropped
  let generation = 0;
  let knownAddedBuffer = deps.getAddedAudio()?.buffer ?? null;
  let projectedFrom: CaptionCue[] | null = null;
  let projectionKey = "";
  let projected: CaptionCue[] = [];

  const usesAdded = () => sourceSelect.value === "added";
  const addedAudio = () => usesAdded() ? deps.getAddedAudio() : null;
  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

  function outputCues(): CaptionCue[] {
    const timeline = deps.getTimeline();
    const added = addedAudio();
    if (!timeline || (usesAdded() && !added)) return [];
    const key = JSON.stringify([sourceSelect.value, timeline.ranges, timeline.speed, timeline.duration, added?.settings]);
    if (projectedFrom !== cues || projectionKey !== key) {
      projected = captionsForOutput(cues, timeline, added);
      projectedFrom = cues;
      projectionKey = key;
    }
    return projected;
  }

  function editorPlayhead() {
    const timeline = deps.getTimeline();
    if (!timeline || (usesAdded() && !addedAudio())) return null;
    return sourceTimeToCaptionTime(video.currentTime, timeline, addedAudio());
  }

  function seekCaption(time: number) {
    const timeline = deps.getTimeline();
    const target = timeline ? captionTimeToSourceTime(time, timeline, addedAudio()) : null;
    if (target === null) {
      status.textContent = "This caption is outside the added audio's current trim or the edited video.";
      return;
    }
    video.pause();
    video.currentTime = target;
  }

  function getStyle(): CaptionStyle {
    return {
      position: position.value as CaptionStyle["position"],
      size: size.value as CaptionStyle["size"],
      highlight: HIGHLIGHT_COLORS[color.value] ?? null,
      uppercase: uppercase.checked,
    };
  }

  // --- Preview over the player ---
  // A canvas over the video (below the crop overlay) draws the caption at the
  // player's position with the same function the export uses. It ignores the
  // pointer, so the player's controls keep working.
  const overlay = document.createElement("canvas");
  overlay.className = "caption-overlay";
  video.after(overlay);
  const overlayCtx = overlay.getContext("2d")!;
  let activeRow: HTMLElement | null = null;
  // The in-panel preview (see renderPreview below)
  const previewCanvas = get<HTMLCanvasElement>("caption-preview-canvas");
  const previewState = get<HTMLElement>("caption-preview-state");
  const previewCtx = previewCanvas.getContext("2d")!;

  function render() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(video.clientWidth * dpr);
    const h = Math.round(video.clientHeight * dpr);
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    overlayCtx.clearRect(0, 0, w, h);
    const timeline = deps.getTimeline();
    const t = timeline ? sourceTimeToMixTime(video.currentTime, timeline) : null;
    let cue: CaptionCue | null = null;
    try {
      cue = t !== null && cues.length ? findCue(outputCues(), t) : null;
    } catch (error) {
      status.textContent = `Fix audio settings to preview captions: ${errorMessage(error)}`;
    }
    const editorTime = editorPlayhead();
    const originalCue = editorTime === null ? null : findCue(cues, editorTime);

    const row = cue && originalCue ? (list.children[cues.indexOf(originalCue)] as HTMLElement | undefined) ?? null : null;
    if (row !== activeRow) {
      activeRow?.classList.remove("active");
      row?.classList.add("active");
      activeRow = row;
    }

    const frame = deps.getFrame();
    if (frame) renderPreview(frame, cue, t ?? 0);
    if (!cue || t === null || !burn.checked || !frame || !w) return;
    const scale = w / frame.width;
    const { region } = frame;
    drawCaption(
      overlayCtx,
      { x: region.x * scale, y: region.y * scale, width: region.width * scale, height: region.height * scale },
      cue,
      t,
      getStyle(),
    );
  }

  // --- Preview in the panel ---
  // The player is usually scrolled out of view while editing (always on a
  // phone), so the panel shows its own copy: the player's current frame, cut to
  // the area the export keeps, with the captions drawn on it. Like the trim
  // panel's phone preview, it copies the frame the player already decoded
  // instead of opening a second <video>, which phone browsers may not paint.
  // Click it to play or pause.
  function renderPreview(frame: NonNullable<ReturnType<CaptionPanelDeps["getFrame"]>>, cue: CaptionCue | null, t: number) {
    previewState.style.display = video.paused ? "" : "none";
    // Skip while the panel is closed or there's no decoded frame yet
    const cssWidth = previewCanvas.parentElement?.clientWidth ?? 0;
    if (!cssWidth || !video.videoWidth || video.readyState < 2) return;
    const { region } = frame;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(Math.min(region.width, cssWidth * dpr)));
    const h = Math.max(1, Math.round((w * region.height) / region.width));
    if (previewCanvas.width !== w || previewCanvas.height !== h) {
      previewCanvas.width = w;
      previewCanvas.height = h;
    }
    // Region is in source pixels; the player's frame may be decoded at another size
    const sx = video.videoWidth / frame.width;
    const sy = video.videoHeight / frame.height;
    previewCtx.drawImage(video, region.x * sx, region.y * sy, region.width * sx, region.height * sy, 0, 0, w, h);
    if (cue && burn.checked) drawCaption(previewCtx, { x: 0, y: 0, width: w, height: h }, cue, t, getStyle());
  }

  previewCanvas.addEventListener("click", () => {
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  });
  // The panel may have been closed while the player moved on
  root.getElementById("panel-captions")?.addEventListener("toggle", () => render());

  let raf = 0;
  const tick = () => {
    render();
    raf = video.paused ? 0 : requestAnimationFrame(tick);
  };
  const onPlay = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const events = ["seeked", "timeupdate", "pause", "loadedmetadata"] as const;
  video.addEventListener("play", onPlay);
  events.forEach((ev) => video.addEventListener(ev, render));
  const resizeObserver = new ResizeObserver(render);
  resizeObserver.observe(video);
  [burn, position, size, color, uppercase].forEach((el) => el.addEventListener("change", render));

  // --- Caption list and editor ---
  // Each caption is a row; clicking one jumps there and opens the editor under
  // it: the text (applied as you type, so the preview follows), its timing, and
  // split / merge / delete.
  const editor = document.createElement("div");
  editor.className = "caption-editor";
  const smallButton = (attrs: string, icon: Parameters<typeof uiIcon>[0], text: string, title: string) =>
    `<button type="button" class="secondary outline ui-btn-sm" ${attrs} title="${title}" aria-label="${title}">${uiIcon(icon)}${text}</button>`;
  editor.innerHTML = `
    <input type="text" class="caption-edit-text" aria-label="Caption text" spellcheck="true" />
    <div class="caption-edit-timeline"></div>
    <div class="ui-timeline-controls"><div class="ui-timeline-controls-row">
      <div class="ui-timeline-edge">
        <label class="ui-time-label">Start <input type="text" class="caption-edit-start" aria-label="Caption start" /></label>
        ${smallButton('data-playhead="start"', "mark-in", "", "Set the start to the playhead")}
      </div>
      <div class="ui-timeline-edge ui-timeline-edge--end">
        ${smallButton('data-playhead="end"', "mark-out", "", "Set the end to the playhead")}
        <label class="ui-time-label">End <input type="text" class="caption-edit-end" aria-label="Caption end" /></label>
      </div>
    </div></div>
    <div class="ui-toolbar ui-toolbar--compact caption-edit-actions">
      ${smallButton('data-action="split"', "scissors", "Split at cursor", "Split where the text cursor is")}
      ${smallButton('data-action="merge"', "merge", "Merge with next", "Join with the next caption")}
      ${smallButton('data-action="delete"', "trash", "Delete", "Delete this caption")}
    </div>`;
  const textInput = editor.querySelector<HTMLInputElement>(".caption-edit-text")!;

  // Timing on the shared timeline: all captions as ranges (the selected one has
  // grips), zoomed to the selected caption. Times are caption (source audio) time.
  const CAPTION_STEP = 0.05;
  const cueTimeline = createTimeline({
    label: "Caption timing",
    minLength: 0.1,
    fineStep: () => CAPTION_STEP,
    onSeek: (time) => seekCaption(time),
    onSelect: (index) => {
      selected = index;
      renderList();
      seekCaption(cues[index].start + 0.01);
    },
    onChange: ({ ranges, active }) => retimeSelected(ranges[active].start, ranges[active].end),
  });
  editor.querySelector(".caption-edit-timeline")!.append(cueTimeline.element);
  const showStart = bindTimeField(editor.querySelector<HTMLInputElement>(".caption-edit-start")!, {
    step: () => CAPTION_STEP,
    onCommit: (t) => cues[selected] && retimeSelected(t, cues[selected].end),
  });
  const showEnd = bindTimeField(editor.querySelector<HTMLInputElement>(".caption-edit-end")!, {
    step: () => CAPTION_STEP,
    onCommit: (t) => cues[selected] && retimeSelected(cues[selected].start, t),
  });

  /** Applies new timing to the selected caption, or explains why there's no room. */
  function retimeSelected(start: number, end: number) {
    const cue = cues[selected];
    if (!cue) return;
    const next = retimeCue(cues, selected, start, end);
    if (next === cues) {
      const { min, max } = cueBounds(cues, selected);
      const until = Number.isFinite(max) ? formatTime(max) : "the end";
      status.textContent = `No room: this caption has to stay between ${formatTime(min)} and ${until}.`;
      updateEditor();
      return;
    }
    status.textContent = "";
    const movedStart = next[selected].start !== cue.start;
    commit(next);
    // Show the edge that moved
    const moved = cues[selected];
    seekCaption(movedStart ? moved.start + 0.01 : Math.max(moved.start, moved.end - 0.05));
  }

  for (const event of ["timeupdate", "seeked"]) {
    video.addEventListener(event, () => {
      const t = editorPlayhead();
      if (t !== null) cueTimeline.setPlayhead(t);
    });
  }
  const mergeBtn = editor.querySelector<HTMLButtonElement>('[data-action="merge"]')!;

  const cueLabel = (cue: CaptionCue) => cue.words.map((w) => w.text).join(" ");

  /** Replaces the captions, keeping the old list for undo. */
  function commit(next: CaptionCue[], select = selected) {
    if (next === cues) return;
    history.push(cues);
    if (history.length > 200) history.shift();
    if (!shiftOf.has(next)) shiftOf.set(next, getShift(cues));
    cues = next;
    selected = select < cues.length ? select : -1;
    renderList();
  }

  function undo() {
    const previous = history.pop();
    if (!previous) return;
    cues = previous;
    textBase = null;
    if (selected >= cues.length) selected = -1;
    renderList();
  }

  function updateEditor() {
    const cue = cues[selected];
    if (!cue) return;
    if (root.activeElement !== textInput) textInput.value = cueLabel(cue);
    showStart(cue.start);
    showEnd(cue.end);
    mergeBtn.disabled = selected >= cues.length - 1;
    const total = Math.max(cues[cues.length - 1].end + 5, cueTimeline.getDuration());
    if (total !== cueTimeline.getDuration()) cueTimeline.setDuration(total);
    cueTimeline.setRanges(cues.map((c) => ({ start: c.start, end: c.end })), selected);
    // Zoom to the caption (with some of its neighbours) unless it's already in view
    const view = cueTimeline.getView();
    const wide = view.end - view.start > Math.max(12, (cue.end - cue.start) * 6);
    if (wide || cue.start < view.start || cue.end > view.end) {
      const pad = Math.max(1.5, (cue.end - cue.start) * 0.75);
      cueTimeline.setView(cue.start - pad, cue.end + pad);
    }
    const playhead = editorPlayhead();
    if (playhead !== null) cueTimeline.setPlayhead(playhead);
  }

  /** Burn-in starts switched on; the panel says "On" only once there are captions to burn. */
  const syncIdle = () => root.getElementById("panel-captions")!.toggleAttribute("data-idle", !cues.length);
  syncIdle();

  function renderList() {
    syncIdle();
    results.style.display = words.length || cues.length ? "" : "none";
    summary.textContent = `${cues.length} caption${cues.length === 1 ? "" : "s"}`;
    undoBtn.disabled = !history.length;
    resetBtn.disabled = !history.length;
    updateShiftLabel();
    list.replaceChildren(
      ...cues.map((cue, i) => {
        const li = document.createElement("li");
        li.classList.toggle("selected", i === selected);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "caption-row";
        button.innerHTML = `<span class="caption-time"></span> <span class="caption-text"></span>`;
        (button.firstElementChild as HTMLElement).textContent = formatTime(cue.start);
        (button.lastElementChild as HTMLElement).textContent = cueLabel(cue);
        button.addEventListener("click", () => {
          // Just inside the caption, so it shows even if it starts between frames
          const start = Math.max(cue.start, addedAudio()?.settings.trimStart ?? 0);
          if (start >= cue.end) status.textContent = "This caption is outside the added audio's current trim.";
          else seekCaption(start + Math.min(0.01, (cue.end - start) / 2));
          if (selected !== i) {
            selected = i;
            renderList();
          }
        });
        li.append(button);
        if (i === selected) li.append(editor);
        return li;
      }),
    );
    updateEditor();
    activeRow = null;
    render();
  }

  // Text: applied as you type. One undo step per edit; Escape puts back what
  // was there when you started; emptying the field deletes the caption.
  let textBase: CaptionCue[] | null = null;
  textInput.addEventListener("input", () => {
    if (selected < 0) return;
    if (!textBase) {
      textBase = cues;
      history.push(cues);
    }
    if (!tokenize(textInput.value).length) return; // deleted when you leave the field
    cues = setCueText(textBase, selected, textInput.value);
    shiftOf.set(cues, getShift(textBase));
    const row = list.children[selected]?.querySelector(".caption-text");
    if (row) row.textContent = cueLabel(cues[selected]);
    undoBtn.disabled = resetBtn.disabled = false;
    render();
  });
  textInput.addEventListener("change", () => {
    const base = textBase;
    textBase = null;
    if (base && selected >= 0 && !tokenize(textInput.value).length) {
      cues = deleteCue(base, selected);
      shiftOf.set(cues, getShift(base));
      selected = -1;
      renderList();
    }
  });
  textInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") textInput.blur();
    else if (e.key === "Escape" && textBase) {
      cues = textBase;
      textBase = null;
      history.pop();
      textInput.value = cueLabel(cues[selected]);
      textInput.blur();
      renderList();
    }
  });

  // Set an edge to the playhead
  editor.querySelectorAll<HTMLButtonElement>("[data-playhead]").forEach((button) => {
    button.addEventListener("click", () => {
      const cue = cues[selected];
      if (!cue) return;
      const value = editorPlayhead();
      if (value === null) {
        status.textContent = "Place the playhead within the added audio before setting caption timing.";
        return;
      }
      if (button.dataset.playhead === "start") retimeSelected(value, cue.end);
      else retimeSelected(cue.start, value);
    });
  });

  editor.querySelector('[data-action="split"]')!.addEventListener("click", () => {
    if (selected < 0) return;
    // Words before the text cursor stay in this caption (one the cursor is inside stays too)
    const caret = textInput.selectionStart ?? textInput.value.length;
    const next = splitCue(cues, selected, tokenize(textInput.value.slice(0, caret)).length);
    if (!next) {
      status.textContent = "To split, click in the text between two words, then Split.";
      return;
    }
    status.textContent = "";
    commit(next);
  });
  mergeBtn.addEventListener("click", () => {
    const next = selected >= 0 ? mergeWithNext(cues, selected) : null;
    if (next) commit(next);
  });
  editor.querySelector('[data-action="delete"]')!.addEventListener("click", () => {
    if (selected >= 0) commit(deleteCue(cues, selected), -1);
  });

  undoBtn.addEventListener("click", undo);
  addBtn.addEventListener("click", () => {
    const playhead = editorPlayhead();
    if (playhead === null) {
      status.textContent = "Place the playhead within the added audio before adding a caption.";
      return;
    }
    const added = insertCue(cues, playhead, "New caption");
    if (!added) {
      status.textContent = "There's already a caption at the playhead, or no room before the next one.";
      return;
    }
    status.textContent = "";
    commit(added.cues, added.index);
    textInput.focus();
    textInput.select();
  });
  // Shift all: how far the captions have been moved from the transcript's
  // timing. Stored per caption list, so undo and reset show the right value.
  const SHIFT_STEP = 0.05;
  const shiftOf = new WeakMap<CaptionCue[], number>();
  const getShift = (list: CaptionCue[]) => shiftOf.get(list) ?? 0;
  function updateShiftLabel() {
    const shift = getShift(cues);
    shiftValue.textContent = `${shift > 0.0005 ? "+" : ""}${shift.toFixed(2)} s`;
  }
  function shiftBy(delta: number) {
    const next = shiftAll(cues, delta);
    if (next === cues) return;
    // The move can be clamped at 0, so measure what actually moved
    shiftOf.set(next, getShift(cues) + (next[0].start - cues[0].start));
    commit(next);
  }
  shiftEarlierBtn.addEventListener("click", () => shiftBy(-SHIFT_STEP));
  shiftLaterBtn.addEventListener("click", () => shiftBy(SHIFT_STEP));

  resetBtn.addEventListener("click", () => {
    const fresh = groupCaptions(words);
    shiftOf.set(fresh, 0);
    commit(fresh, -1);
    status.textContent = "Captions reset to the transcript.";
  });
  // Ctrl/Cmd+Z in the panel (outside the text field, which has its own undo)
  root.getElementById("panel-captions")?.addEventListener("keydown", (e) => {
    const ke = e as KeyboardEvent;
    if ((ke.ctrlKey || ke.metaKey) && !ke.shiftKey && ke.key.toLowerCase() === "z" && ke.target !== textInput) {
      ke.preventDefault();
      undo();
    }
  });

  function showResults() {
    cues = groupCaptions(words);
    history = [];
    selected = -1;
    renderList();
  }

  function download(text: string, ext: string, mime: string) {
    const base = (deps.getFileName() ?? "captions").replace(/\.[^.]+$/, "");
    void saveFile(new Blob([text], { type: mime }), `${base}.${ext}`);
  }
  function downloadSubtitles(ext: "srt" | "vtt") {
    try {
      const output = outputCues();
      if (!output.length) {
        status.textContent = "No captions fall within the edited video and audio trim.";
        return;
      }
      download(ext === "srt" ? toSrt(output) : toVtt(output), ext, ext === "srt" ? "application/x-subrip" : "text/vtt");
    } catch (error) {
      logger.error("Subtitle export failed:", error);
      status.textContent = `Subtitle export failed: ${errorMessage(error)}`;
    }
  }
  srtBtn.addEventListener("click", () => downloadSubtitles("srt"));
  vttBtn.addEventListener("click", () => downloadSubtitles("vtt"));

  // --- Transcription ---
  function setRunning(on: boolean) {
    running = on;
    transcribeBtn.disabled = on || (usesAdded() && (!deps.getAddedAudio() || deps.isAddedAudioBusy()));
    cancelBtn.style.display = on ? "" : "none";
    progress.style.display = on ? "" : "none";
    modelSelect.disabled = languageSelect.disabled = on;
  }

  async function transcribe() {
    const input = deps.getInput();
    if (!input || running) return;
    const myGeneration = generation;
    const isCancelled = () => cancelRequested || myGeneration !== generation;
    cancelRequested = false;
    setRunning(true);
    progress.removeAttribute("value"); // indeterminate until there's a fraction
    const started = performance.now();
    let levels: Float32Array | null = null;
    try {
      const options: TranscriptionOptions = {
        model: modelSelect.value as WhisperModelId,
        language: languageSelect.value || null,
        isCancelled,
        onProgress: (message: string, fraction?: number) => {
          if (isCancelled()) return;
          status.textContent = message;
          if (fraction !== undefined) progress.value = fraction;
          else progress.removeAttribute("value");
        },
      };
      if (!usesAdded()) options.onAudio = (pcm, rate) => (levels = loudnessEnvelope(pcm, rate));
      let result: CaptionWord[] | null;
      if (usesAdded()) {
        const added = deps.getAddedAudio();
        const timeline = deps.getTimeline();
        if (!added || !timeline || deps.isAddedAudioBusy()) throw new Error("Finish adding audio or recording narration first.");
        captionsForOutput([], timeline, added);
        result = await transcription.buffer(added.buffer, options);
      } else {
        const track = await input.getPrimaryAudioTrack();
        if (isCancelled()) return;
        if (!track) throw new Error("This video has no audio to transcribe. Add audio or record narration, then select that source.");
        if (!(await track.canDecode())) throw new Error("This browser can't decode this video's audio.");
        if (isCancelled()) return;
        result = await transcription.track(track, options);
      }
      if (myGeneration !== generation) return;
      if (!result || cancelRequested) {
        status.textContent = "Transcription cancelled.";
        return;
      }
      words = result;
      showResults();
      if (!usesAdded()) deps.onTranscribed?.(words, levels);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      status.textContent = words.length ? `Transcribed in ${seconds}s.` : "No speech found.";
      logger.log(`💬 Transcribed ${words.length} words into ${cues.length} captions in ${seconds}s.`);
    } catch (err: unknown) {
      logger.error("Transcription failed:", err);
      if (myGeneration === generation) status.textContent = `Transcription failed: ${errorMessage(err)}`;
    } finally {
      if (myGeneration === generation) setRunning(false);
    }
  }
  transcribeBtn.addEventListener("click", () => void transcribe());
  cancelBtn.addEventListener("click", () => {
    cancelRequested = true;
    status.textContent = "Cancelling…";
  });

  function reset() {
    generation++;
    cancelRequested = true;
    words = [];
    cues = [];
    history = [];
    selected = -1;
    textBase = null;
    syncIdle();
    list.replaceChildren();
    results.style.display = "none";
    status.textContent = "";
    setRunning(false);
    render();
  }

  function updateSourceControls() {
    const audio = deps.getAddedAudio();
    addedOption.disabled = !audio || deps.isAddedAudioBusy();
    addedOption.textContent = audio ? "Added audio / narration" : "Added audio / narration (add audio first)";
    sourceHint.textContent = usesAdded()
      ? "Editor times refer to the added audio file. Preview and exports apply its trim and offset on the edited video. Use Prepare mix preview in Add Audio to hear the mix."
      : "Editor times refer to the original video. Preview, subtitle downloads, and burn-in follow the edited video.";
    setRunning(running);
  }

  sourceSelect.addEventListener("change", () => {
    reset();
    updateSourceControls();
    status.textContent = "Caption source changed. Transcribe the selected source to create its captions.";
  });
  updateSourceControls();

  return {
    /** Captions and style for the export, or null when there's nothing to burn in. */
    getBurnIn() {
      const timeline = deps.getTimeline();
      if (!burn.checked || !cues.length || !timeline) return null;
      const output = outputCues();
      return output.length ? {
        cues: output,
        style: getStyle(),
        toCaptionTime: (sourceTime: number) => sourceTimeToMixTime(sourceTime, timeline),
      } : null;
    },
    onAudioChanged() {
      const buffer = deps.getAddedAudio()?.buffer ?? null;
      if (buffer !== knownAddedBuffer && usesAdded()) {
        reset();
        status.textContent = buffer
          ? "Added audio changed. Transcribe it to create new captions."
          : "Added audio was removed or disabled. Choose a caption source and transcribe again.";
      }
      knownAddedBuffer = buffer;
      updateSourceControls();
      if (status.textContent?.startsWith("Fix audio settings to preview captions:")) status.textContent = "";
      render();
    },
    /** Takes a transcript of the original soundtrack made elsewhere, unless captions exist or one is running. */
    useTranscript(next: CaptionWord[]) {
      if (running || usesAdded() || words.length || cues.length || !next.length) return false;
      words = next;
      showResults();
      status.textContent = "Using the transcript from Edit by Transcript.";
      return true;
    },
    onVideoLoaded() {
      sourceSelect.value = "original";
      reset();
      updateSourceControls();
    },
    dispose: reset,
  };
}

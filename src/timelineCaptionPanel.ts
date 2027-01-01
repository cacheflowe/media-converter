// Captions in the timeline workspace: transcribes the clips, shows the captions
// in the strip's lane and over the preview, and edits the one that is picked.
// The timeline (src/timelineWorkflow.ts) owns the captions, so cuts and captions
// share one undo. Where captions fall is worked out in src/timelineCaptions.ts.
import { shiftAll, retimeCue } from "./captionEdit";
import { createCaptionEditor, cueLabel } from "./captionEditor";
import { drawCaption, findCue, groupCaptions, toSrt, toVtt, type CaptionCue } from "./captions";
import { createCaptionStyle } from "./captionStyle";
import { logger } from "./logger";
import { saveFile } from "./outputFolder";
import { addTimelineCaption, clipTimeToTimeline, timelineCaptions, withClipCaptions, type ClipCaptions, type TimelineCue } from "./timelineCaptions";
import type { TimelinePiece } from "./timelineEdit";
import type { TimelinePlayer } from "./timelinePlayer";
import type { ToolkitRoot } from "./toolkitCore";
import type { transcribeTrack, WhisperModelId } from "./transcribe";
import type { ClipStrip } from "./uiClipStrip";
import type { SequenceClip } from "./videoSequence";

export interface TimelineCaptionDeps {
  root: ToolkitRoot;
  stage: HTMLCanvasElement;
  strip: ClipStrip;
  player: TimelinePlayer;
  getPieces(): TimelinePiece[];
  getCaptions(): ClipCaptions;
  /**
   * Stores new captions. `push` is an undo step; `replace` continues the last one
   * (typing); `drop` puts back what was there before it.
   */
  store(captions: ClipCaptions, how: "push" | "replace" | "drop"): void;
  /** The strip or the clips are in use: a finished transcript waits. */
  isBusy(): boolean;
  message(text: string): void;
  /** The style changed, or transcribing started or stopped. */
  onStyle(): void;
  onRunning(): void;
  /** A caption was picked (so nothing else should be). */
  onPick(): void;
  transcribe: typeof transcribeTrack;
}

const SHIFT_STEP = 0.05;
/** Captions fade in this quickly; a paused preview shows them fully drawn. */
const FADE_IN = 0.1;

export function createTimelineCaptionPanel(deps: TimelineCaptionDeps) {
  const { root, stage, strip, player } = deps;
  const get = <T extends HTMLElement>(id: string) => {
    const element = root.getElementById(`timeline-caption-${id}`);
    if (!element) throw new Error(`Missing timeline control #timeline-caption-${id}.`);
    return element as T;
  };
  const transcribeButton = get<HTMLButtonElement>("transcribe");
  const cancelButton = get<HTMLButtonElement>("cancel");
  const addButton = get<HTMLButtonElement>("add");
  const progress = get<HTMLProgressElement>("progress");
  const status = get<HTMLElement>("status");
  const results = get<HTMLElement>("results");
  const model = get<HTMLSelectElement>("model");
  const language = get<HTMLSelectElement>("language");
  const slot = get<HTMLElement>("editor");
  const overlay = get<HTMLCanvasElement>("overlay");
  const overlayContext = overlay.getContext("2d")!;

  /** The captions as they play, kept up to date by update(). */
  let output: TimelineCue[] = [];
  let selected: { clip: SequenceClip; index: number; near: number } | null = null;
  let running: { canceled: boolean } | null = null;
  let locked = false;

  const style = createCaptionStyle(root, "timeline-caption", () => {
    draw();
    deps.onStyle();
  });
  const cuesOf = (clip: SequenceClip) => deps.getCaptions().get(clip) ?? [];
  const store = (clip: SequenceClip, cues: CaptionCue[], how: "push" | "replace" | "drop" = "push") =>
    deps.store(withClipCaptions(deps.getCaptions(), clip, cues), how);

  // --- The picked caption ---

  /** The picked caption's place among those that play (a duplicated clip shows it more than once). */
  function selectedAt(): number {
    if (!selected) return -1;
    let best = -1;
    output.forEach((cue, i) => {
      if (cue.clip !== selected!.clip || cue.index !== selected!.index) return;
      if (best < 0 || Math.abs(cue.start - selected!.near) < Math.abs(output[best].start - selected!.near)) best = i;
    });
    return best;
  }

  function pick(at: number) {
    const cue = output[at];
    selected = cue ? { clip: cue.clip, index: cue.index, near: cue.start } : null;
    if (selected) deps.onPick();
    editor.forgetTyping();
    update();
  }

  const editor = createCaptionEditor({
    getCues: () => (selected ? cuesOf(selected.clip) : []),
    getSelected: () => selected?.index ?? -1,
    select: () => {},
    commit(cues, select) {
      if (!selected) return;
      const { clip } = selected;
      if (select !== undefined) selected = select < 0 ? null : { ...selected, index: select };
      store(clip, cues);
    },
    type: (cues, first) => selected && store(selected.clip, cues, first ? "push" : "replace"),
    endTyping(cues, select, undone) {
      if (!selected) return;
      const { clip } = selected;
      if (select < 0) selected = null;
      store(clip, cues, undone ? "drop" : "replace");
    },
    seek(time) {
      if (!selected) return;
      const at = clipTimeToTimeline(deps.getPieces(), selected.clip, time, selected.near);
      if (at !== null) void player.seek(at);
    },
    playhead() {
      const pieces = deps.getPieces();
      const time = player.getTime();
      const piece = pieces[player.indexAt(time)];
      if (!selected || piece?.clip !== selected.clip) return null;
      return piece.start + time - player.getOffsets()[player.indexAt(time)];
    },
    noPlayhead: "Move the playhead to this caption's clip first.",
    message: deps.message,
    offset: () => output[selectedAt()]?.shift ?? 0,
    // The next caption may have been cut, or play somewhere else
    canMerge() {
      const at = selectedAt();
      const next = output[at + 1];
      return !!next && next.clip === output[at].clip && next.index === output[at].index + 1 && next.shift === output[at].shift;
    },
    onDone: () => pick(-1),
  }, { timing: false });
  slot.append(editor.element);

  /** Picks the caption and shows it at its start. */
  function open(at: number) {
    pick(at);
    const cue = output[at];
    if (cue) void player.seek(Math.min(cue.start + 0.01, (cue.start + cue.end) / 2));
  }

  /** An edge was dragged in the lane; `time` is on the timeline. */
  function retime(at: number, edge: "start" | "end", time: number, final: boolean) {
    const cue = output[at];
    if (!cue) return;
    const inClip = time - cue.shift;
    if (!final) {
      void player.showFrame(cue.clip, edge === "end" ? inClip - 0.05 : inClip);
      clear();
      return;
    }
    const cues = cuesOf(cue.clip);
    const whole = cues[cue.index];
    if (Math.abs(time - cue[edge]) > 1e-4) {
      selected = { clip: cue.clip, index: cue.index, near: edge === "start" ? time : cue.start };
      const next = retimeCue(cues, cue.index, edge === "start" ? inClip : whole.start, edge === "end" ? inClip : whole.end);
      if (next !== cues) store(cue.clip, next);
    }
    void player.seek(edge === "start" ? time + 0.01 : Math.max(cue.start, time - 0.05));
  }

  // --- Showing them ---

  let drawn = false;
  function clear() {
    if (drawn) overlayContext.clearRect(0, 0, overlay.width, overlay.height);
    drawn = false;
  }

  /** Draws the caption at the playhead over the preview, as the export will. */
  function draw(time = player.getTime()) {
    if (overlay.width !== stage.width || overlay.height !== stage.height) {
      [overlay.width, overlay.height] = [stage.width, stage.height];
      drawn = false;
    }
    clear();
    const cue = findCue(output, time);
    strip.setLaneCurrent("captions", output.findIndex((other) => other === cue));
    if (!cue || !style.burns()) return;
    const shown = player.isPlaying() ? time : Math.max(time, Math.min(cue.start + FADE_IN, cue.end));
    drawCaption(overlayContext, { x: 0, y: 0, width: overlay.width, height: overlay.height }, cue, shown, style.read());
    drawn = true;
  }

  const clipsToTranscribe = () => {
    const withSound = [...new Set(deps.getPieces().map((piece) => piece.clip))].filter((clip) => clip.hasAudio);
    const fresh = withSound.filter((clip) => !deps.getCaptions().has(clip));
    return { withSound, fresh };
  };

  function syncControls() {
    const { withSound, fresh } = clipsToTranscribe();
    const some = fresh.length > 0 && fresh.length < withSound.length;
    transcribeButton.lastChild!.textContent = !withSound.length
      ? "No sound to transcribe"
      : !fresh.length ? "Transcribe again"
      : some ? `Transcribe ${fresh.length} new clip${fresh.length === 1 ? "" : "s"}` : "Transcribe the clips";
    transcribeButton.disabled = locked || !!running || !withSound.length;
    addButton.disabled = locked || !deps.getPieces().length;
    model.disabled = language.disabled = !!running;
    cancelButton.hidden = progress.hidden = !running;
    results.hidden = !output.length;
    slot.inert = locked;
    get("summary").textContent = `${output.length} caption${output.length === 1 ? "" : "s"}`;
    // The card says "On" only once there are captions to burn in
    root.getElementById("panel-timeline-captions")!.toggleAttribute("data-idle", !output.length);
  }

  /** Shows the captions after any change to them or to the clips. */
  function update() {
    output = timelineCaptions(deps.getPieces(), deps.getCaptions());
    let at = selectedAt();
    // While typing, a caption stays open even if its new words fall in a part that was cut
    if (at < 0 && !editor.isTyping()) selected = null;
    if (at >= 0) selected!.near = output[at].start;
    else at = -1;
    strip.setLane("captions", output.map((cue) => ({ text: cueLabel(cue), start: cue.start, end: cue.end, min: cue.min, max: cue.max })), at);
    slot.hidden = !selected;
    if (selected) editor.update();
    syncControls();
    draw();
  }

  // --- Transcribing ---

  async function transcribe() {
    const { withSound, fresh } = clipsToTranscribe();
    const clips = fresh.length ? fresh : withSound;
    if (!clips.length || running) return;
    const job = (running = { canceled: false });
    const isCancelled = () => job.canceled;
    progress.removeAttribute("value");
    status.textContent = "";
    syncControls();
    deps.onRunning();
    let words = 0;
    try {
      for (const [number, clip] of clips.entries()) {
        const track = await clip.input.getPrimaryAudioTrack();
        if (isCancelled()) break;
        if (!track || !(await track.canDecode())) throw new Error(`${clip.file.name}: this browser can't decode the clip's audio.`);
        const result = await deps.transcribe(track, {
          model: model.value as WhisperModelId,
          language: language.value || null,
          isCancelled,
          onProgress(text, fraction) {
            if (isCancelled()) return;
            status.textContent = clips.length > 1 ? `Clip ${number + 1} of ${clips.length}: ${text}` : text;
            if (fraction === undefined) progress.removeAttribute("value");
            else progress.value = fraction;
          },
        });
        // Never change the timeline under a drag, while typing, or while clips are being added
        while (!isCancelled() && (deps.isBusy() || editor.isTyping())) await new Promise((resolve) => setTimeout(resolve, 100));
        if (!result || isCancelled()) break;
        words += result.length;
        if (selected?.clip === clip) pick(-1);
        store(clip, groupCaptions(result));
      }
      if (running !== job) return;
      status.textContent = job.canceled
        ? "Canceled. Clips that were finished keep their captions."
        : words ? "Captions added. Tap one under the clips to edit it." : "No speech found.";
    } catch (error) {
      if (running !== job) return;
      logger.error("Transcription failed:", error);
      status.textContent = `Transcription failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      if (running === job) {
        running = null;
        syncControls();
        deps.onRunning();
      }
    }
  }
  transcribeButton.addEventListener("click", () => void transcribe());
  cancelButton.addEventListener("click", () => {
    if (running) running.canceled = true;
    status.textContent = "Canceling…";
  });

  // --- Other controls ---

  addButton.addEventListener("click", () => {
    player.pause();
    const added = addTimelineCaption(deps.getPieces(), deps.getCaptions(), player.getTime(), "New caption");
    if (!added) {
      deps.message("There's already a caption at the playhead, or no room before the next one.");
      return;
    }
    deps.message("");
    editor.forgetTyping();
    deps.onPick();
    selected = { clip: added.clip, index: added.index, near: player.getTime() };
    store(added.clip, added.cues);
    editor.focusText();
  });

  function shift(delta: number) {
    const next = new Map(deps.getCaptions());
    for (const [clip, cues] of next) next.set(clip, shiftAll(cues, delta));
    deps.store(next, "push");
    deps.message(`All captions moved ${SHIFT_STEP} s ${delta < 0 ? "earlier" : "later"}.`);
  }
  get("shift-earlier").addEventListener("click", () => shift(-SHIFT_STEP));
  get("shift-later").addEventListener("click", () => shift(SHIFT_STEP));

  for (const ext of ["srt", "vtt"] as const) {
    get(`download-${ext}`).addEventListener("click", () => {
      const name = deps.getPieces()[0]?.clip.file.name.replace(/\.[^.]+$/, "") ?? "captions";
      const text = ext === "srt" ? toSrt(output) : toVtt(output);
      void saveFile(new Blob([text], { type: ext === "srt" ? "application/x-subrip" : "text/vtt" }), `${name}_joined.${ext}`);
    });
  }

  return {
    update,
    draw,
    clear,
    open,
    close() { if (selected) pick(-1); },
    retime,
    style,
    /** Deletes a caption of the lane. */
    remove(at: number) {
      const cue = output[at];
      if (!cue) return;
      selected = null;
      store(cue.clip, cuesOf(cue.clip).filter((_, index) => index !== cue.index));
    },
    /** The captions as they play, without the timeline's own fields. */
    getCues: (): CaptionCue[] => output.map(({ start, end, words }) => ({ start, end, words })),
    /** Draws the captions onto exported frames, or null when there's nothing to burn in. */
    getBurnIn() {
      if (!style.burns() || !output.length) return null;
      const cues = output;
      const look = style.read();
      return (ctx: CanvasRenderingContext2D, time: number, width: number, height: number) => {
        const cue = findCue(cues, time);
        if (cue) drawCaption(ctx, { x: 0, y: 0, width, height }, cue, time, look);
      };
    },
    forgetTyping: editor.forgetTyping,
    isRunning: () => !!running,
    /** Blocks editing while the timeline is exporting or reading clips. */
    setLocked(on: boolean) {
      locked = on;
      syncControls();
    },
    reset() {
      if (running) running.canceled = true;
      running = null;
      selected = null;
      editor.forgetTyping();
      status.textContent = "";
      update();
    },
  };
}

// The editor for one caption: its text (applied as you type, so the preview
// follows), its timing, and split / merge / delete. Shared by the Captions panel
// (src/captionPanel.ts) and the timeline (src/timelineCaptionPanel.ts), which own
// the captions and their undo; the edits themselves are in src/captionEdit.ts.
import { cueBounds, deleteCue, mergeWithNext, retimeCue, setCueText, splitCue, tokenize } from "./captionEdit";
import type { CaptionCue } from "./captions";
import { uiIcon } from "./uiKit";
import { bindTimeField, createTimeline, formatTimecode } from "./uiTimeline";

export interface CaptionEditorHost {
  getCues(): CaptionCue[];
  /** The caption being edited, or -1. */
  getSelected(): number;
  /** Another caption was picked on the timing strip. */
  select(index: number): void;
  /** One finished edit (an undo step). `select`: the caption to edit next, -1 for none. */
  commit(cues: CaptionCue[], select?: number): void;
  /** The text while typing. `first`: keep the captions from before it for undo. */
  type(cues: CaptionCue[], first: boolean): void;
  /** Typing ended by emptying the caption, or was `undone` with Escape (drop its undo step). */
  endTyping(cues: CaptionCue[], select: number, undone: boolean): void;
  /** Times here are the captions' own. */
  seek(time: number): void;
  playhead(): number | null;
  message(text: string): void;
  /** Said when there is no playhead() to use. */
  noPlayhead: string;
  /** Added to the times shown, e.g. where the caption's clip sits on a timeline. */
  offset?(): number;
  canMerge?(): boolean;
  /** Adds a Done button. */
  onDone?(): void;
}

const STEP = 0.05;
export const cueLabel = (cue: CaptionCue) => cue.words.map((word) => word.text).join(" ");

/** `timing`: include a strip with every caption, for retiming where the page has none. */
export function createCaptionEditor(host: CaptionEditorHost, { timing = true } = {}) {
  const element = document.createElement("div");
  element.className = "caption-editor";
  const smallButton = (attrs: string, icon: Parameters<typeof uiIcon>[0], text: string, title: string) =>
    `<button type="button" class="secondary outline ui-btn-sm" ${attrs} title="${title}" aria-label="${title}">${uiIcon(icon)}${text}</button>`;
  element.innerHTML = `
    <input type="text" class="caption-edit-text" aria-label="Caption text" spellcheck="true" />
    <div class="caption-edit-timeline"></div>
    <div class="ui-timeline-controls"><div class="ui-timeline-controls-row">
      <div class="ui-timeline-edge ui-toolbar--touch">
        <label class="ui-time-label">Start <input type="text" class="caption-edit-start" aria-label="Caption start" /></label>
        ${smallButton('data-playhead="start"', "mark-in", "", "Set the start to the playhead")}
      </div>
      <div class="ui-timeline-edge ui-timeline-edge--end ui-toolbar--touch">
        ${smallButton('data-playhead="end"', "mark-out", "", "Set the end to the playhead")}
        <label class="ui-time-label">End <input type="text" class="caption-edit-end" aria-label="Caption end" /></label>
      </div>
    </div></div>
    <div class="ui-toolbar ui-toolbar--compact ui-toolbar--touch caption-edit-actions">
      ${smallButton('data-action="split"', "scissors", "Split at cursor", "Split where the text cursor is")}
      ${smallButton('data-action="merge"', "merge", "Merge with next", "Join with the next caption")}
      ${smallButton('data-action="delete"', "trash", "Delete", "Delete this caption")}
      ${host.onDone ? smallButton('data-action="done"', "check", "Done", "Close the caption editor") : ""}
    </div>`;
  const textInput = element.querySelector<HTMLInputElement>(".caption-edit-text")!;
  const action = (name: string) => element.querySelector<HTMLButtonElement>(`[data-action="${name}"]`)!;
  const offset = () => host.offset?.() ?? 0;
  const selectedCue = (): CaptionCue | undefined => host.getCues()[host.getSelected()];

  // Timing on the shared timeline: all captions as ranges (the selected one has
  // grips), zoomed to the selected caption
  const strip = timing ? createTimeline({
    label: "Caption timing",
    minLength: 0.1,
    fineStep: () => STEP,
    onSeek: (time) => host.seek(time),
    onSelect: (index) => host.select(index),
    onChange: ({ ranges, active }) => retime(ranges[active].start, ranges[active].end),
  }) : null;
  if (strip) element.querySelector(".caption-edit-timeline")!.append(strip.element);
  const showStart = bindTimeField(element.querySelector<HTMLInputElement>(".caption-edit-start")!, {
    step: () => STEP,
    onCommit: (t) => { const cue = selectedCue(); if (cue) retime(t - offset(), cue.end); },
  });
  const showEnd = bindTimeField(element.querySelector<HTMLInputElement>(".caption-edit-end")!, {
    step: () => STEP,
    onCommit: (t) => { const cue = selectedCue(); if (cue) retime(cue.start, t - offset()); },
  });

  /** Applies new timing to the selected caption, or explains why there's no room. */
  function retime(start: number, end: number) {
    const cues = host.getCues();
    const index = host.getSelected();
    const cue = cues[index];
    if (!cue) return;
    const next = retimeCue(cues, index, start, end);
    if (next === cues) {
      const { min, max } = cueBounds(cues, index);
      const until = Number.isFinite(max) ? formatTimecode(max + offset(), 1) : "the end";
      host.message(`No room: this caption has to stay between ${formatTimecode(min + offset(), 1)} and ${until}.`);
      update();
      return;
    }
    host.message("");
    const movedStart = next[index].start !== cue.start;
    host.commit(next);
    // Show the edge that moved
    const moved = next[index];
    host.seek(movedStart ? moved.start + 0.01 : Math.max(moved.start, moved.end - 0.05));
  }

  /** Shows the selected caption as it is now. */
  function update() {
    const cues = host.getCues();
    const index = host.getSelected();
    const cue = cues[index];
    if (!cue) return;
    // Another caption was opened without leaving the field (Safari keeps focus there on a tap)
    if (textBase && index !== textIndex) textBase = null;
    if (!textBase) textInput.value = cueLabel(cue);
    showStart(cue.start + offset());
    showEnd(cue.end + offset());
    action("merge").disabled = index >= cues.length - 1 || host.canMerge?.() === false;
    if (!strip) return;
    const total = Math.max(cues[cues.length - 1].end + 5, strip.getDuration());
    if (total !== strip.getDuration()) strip.setDuration(total);
    strip.setRanges(cues.map((c) => ({ start: c.start, end: c.end })), index);
    // Zoom to the caption (with some of its neighbours) unless it's already in view
    const view = strip.getView();
    const wide = view.end - view.start > Math.max(12, (cue.end - cue.start) * 6);
    if (wide || cue.start < view.start || cue.end > view.end) {
      const pad = Math.max(1.5, (cue.end - cue.start) * 0.75);
      strip.setView(cue.start - pad, cue.end + pad);
    }
    const playhead = host.playhead();
    if (playhead !== null) strip.setPlayhead(playhead);
  }

  // Text: applied as you type. One undo step per edit; Escape puts back what
  // was there when you started; emptying the field deletes the caption.
  let textBase: CaptionCue[] | null = null;
  let textIndex = -1;
  textInput.addEventListener("input", () => {
    if (!selectedCue()) return;
    const first = !textBase;
    if (!textBase) {
      textBase = host.getCues();
      textIndex = host.getSelected();
    }
    // An empty caption is deleted when you leave the field
    const empty = !tokenize(textInput.value).length;
    if (first || !empty) host.type(empty ? textBase : setCueText(textBase, textIndex, textInput.value), first);
  });
  textInput.addEventListener("change", () => {
    const base = textBase;
    textBase = null;
    if (base && !tokenize(textInput.value).length) host.endTyping(deleteCue(base, textIndex), -1, false);
  });
  textInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") textInput.blur();
    else if (e.key === "Escape" && textBase) {
      const base = textBase;
      textBase = null;
      textInput.value = cueLabel(base[textIndex]);
      textInput.blur();
      host.endTyping(base, textIndex, true);
    }
  });

  // Set an edge to the playhead
  element.querySelectorAll<HTMLButtonElement>("[data-playhead]").forEach((button) => {
    button.addEventListener("click", () => {
      const cue = selectedCue();
      if (!cue) return;
      const value = host.playhead();
      if (value === null) {
        host.message(host.noPlayhead);
        return;
      }
      if (button.dataset.playhead === "start") retime(value, cue.end);
      else retime(cue.start, value);
    });
  });

  action("split").addEventListener("click", () => {
    if (!selectedCue()) return;
    // Words before the text cursor stay in this caption (one the cursor is inside stays too)
    const caret = textInput.selectionStart ?? textInput.value.length;
    const next = splitCue(host.getCues(), host.getSelected(), tokenize(textInput.value.slice(0, caret)).length);
    if (!next) {
      host.message("To split, click in the text between two words, then Split.");
      return;
    }
    host.message("");
    host.commit(next);
  });
  action("merge").addEventListener("click", () => {
    const next = selectedCue() ? mergeWithNext(host.getCues(), host.getSelected()) : null;
    if (next) host.commit(next);
  });
  action("delete").addEventListener("click", () => {
    if (selectedCue()) host.commit(deleteCue(host.getCues(), host.getSelected()), -1);
  });
  if (host.onDone) action("done").addEventListener("click", () => host.onDone!());

  return {
    element,
    update,
    /** Moves the timing strip's playhead. */
    setPlayhead: (time: number) => strip?.setPlayhead(time),
    focusText() {
      textInput.focus();
      textInput.select();
    },
    isTyping: () => !!textBase,
    /** The captions changed from outside (undo, reset): what's being typed no longer applies. */
    forgetTyping: () => { textBase = null; },
  };
}

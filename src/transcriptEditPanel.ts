// "Edit by Transcript" panel in the video workspace: the soundtrack's words as
// a document. Select words (click, drag, Shift+click, double-click for a
// sentence) and cut them; cut pauses and filler sounds in one click. Every
// change turns into Time Crop sections (see transcriptEdit.ts), so the trim
// timeline, the preview's gap skipping and every export follow it. Shares one
// transcript with the Captions panel through `onTranscribed` / `useTranscript`.

import { logger } from "./logger";
import type { Input, InputAudioTrack } from "mediabunny";
import { formatDuration } from "./shared";
import { uiIcon } from "./uiKit";
import { transcribeTrack, type CaptionWord, type TranscriptionOptions, type WhisperModelId } from "./transcribe";
import {
  findPauses,
  isFiller,
  keptRanges,
  loudnessEnvelope,
  pauseSlots,
  sentenceAround,
  type TimeSpan,
} from "./transcriptEdit";
import type { TrimRange } from "./trimController";

export interface TranscriptEditDeps {
  getInput(): Input | null;
  /** Source duration in seconds. */
  getDuration(): number;
  media: HTMLVideoElement;
  /** Turns Time Crop on with these sections, or back off with null. */
  applyRanges(ranges: TrimRange[] | null): void;
  /** A new transcript of the original soundtrack (for the Captions panel). */
  onTranscribed?(words: CaptionWord[], levels: Float32Array | null): void;
}

type Transcribe = (track: InputAudioTrack, opts: TranscriptionOptions) => Promise<CaptionWord[] | null>;
type Snapshot = { words: Set<number>; pauses: TimeSpan[] };

const PARAGRAPH_GAP_SECONDS = 2;

export function createTranscriptEditPanel(root: Document | ShadowRoot, deps: TranscriptEditDeps, transcribe: Transcribe = transcribeTrack) {
  const g = <T extends HTMLElement>(id: string) => {
    const el = root.getElementById(id) as T | null;
    if (!el) throw new Error(`Missing transcript edit element #${id}.`);
    return el;
  };
  const modelSelect = g<HTMLSelectElement>("transcript-edit-model");
  const languageSelect = g<HTMLSelectElement>("transcript-edit-language");
  const transcribeBtn = g<HTMLButtonElement>("transcript-edit-transcribe");
  const cancelBtn = g<HTMLButtonElement>("transcript-edit-cancel");
  const progress = g<HTMLProgressElement>("transcript-edit-progress");
  const status = g<HTMLElement>("transcript-edit-status");
  const results = g<HTMLElement>("transcript-edit-results");
  const doc = g<HTMLElement>("transcript-edit-doc");
  const fillersBtn = g<HTMLButtonElement>("transcript-edit-fillers");
  const pausesBtn = g<HTMLButtonElement>("transcript-edit-pauses");
  const undoBtn = g<HTMLButtonElement>("transcript-edit-undo");
  const restoreBtn = g<HTMLButtonElement>("transcript-edit-restore");
  const toggleBtn = g<HTMLButtonElement>("transcript-edit-toggle");
  const sentenceBtn = g<HTMLButtonElement>("transcript-edit-sentence");
  const summary = g<HTMLElement>("transcript-edit-summary");
  const pauseMin = g<HTMLInputElement>("transcript-edit-pause-min");
  const padding = g<HTMLInputElement>("transcript-edit-padding");
  const { media } = deps;

  let words: CaptionWord[] = [];
  let levels: Float32Array | null = null;
  let pauses: TimeSpan[] = [];
  let cutWords = new Set<number>();
  let cutPauses = new Set<number>();
  let history: Snapshot[] = [];
  // Selected words: anchor is where the selection started, focus where it ends (-1: none)
  let anchor = -1;
  let focus = -1;
  let dragging = false;
  // Whether the Time Crop sections currently come from this panel
  let applied = false;
  let running = false;
  let cancelRequested = false;
  // Bumped on reset, so a transcription of the previous video is dropped
  let generation = 0;
  let wordEls: HTMLElement[] = [];
  let pauseEls: HTMLElement[] = [];
  let current = -1;

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const overlaps = (a: TimeSpan, b: TimeSpan) => a.start < b.end && b.start < a.end;
  const pauseIndicesFor = (spans: TimeSpan[]) =>
    new Set(pauses.flatMap((pause, k) => (spans.some((span) => overlaps(span, pause)) ? [k] : [])));
  const snapshot = (): Snapshot => ({ words: new Set(cutWords), pauses: [...cutPauses].map((k) => pauses[k]) });
  function restore(state: Snapshot) {
    cutWords = new Set(state.words);
    cutPauses = pauseIndicesFor(state.pauses);
  }
  const selection = (): [number, number] | null => (anchor < 0 ? null : [Math.min(anchor, focus), Math.max(anchor, focus)]);
  const selectedIndices = () => {
    const sel = selection();
    return sel ? Array.from({ length: sel[1] - sel[0] + 1 }, (_, k) => sel[0] + k) : [];
  };

  const rangesNow = () =>
    keptRanges({ words, cutWords, pauses, cutPauses, duration: deps.getDuration(), padding: Number(padding.value) });

  function apply() {
    const ranges = rangesNow();
    if (ranges) {
      if (!ranges.length) return;
      deps.applyRanges(ranges);
      applied = true;
    } else if (applied) {
      deps.applyRanges(null);
      applied = false;
    }
  }

  /** Runs one undoable change, then updates the view and the Time Crop. */
  function edit(change: () => void, done?: string) {
    const before = snapshot();
    change();
    const ranges = rangesNow();
    if (ranges && !ranges.length) {
      restore(before);
      status.textContent = "That would cut the whole video.";
      update();
      return;
    }
    history.push(before);
    if (history.length > 200) history.shift();
    status.textContent = done ?? "";
    update();
    apply();
  }

  function undo() {
    const previous = history.pop();
    if (!previous) return;
    restore(previous);
    status.textContent = "Undone.";
    update();
    apply();
  }

  // --- Document ---
  function renderDoc() {
    wordEls = [];
    pauseEls = [];
    current = -1;
    const before = new Map<number, number[]>();
    pauseSlots(words, pauses).forEach((slot, k) => before.set(slot, [...(before.get(slot) ?? []), k]));
    let paragraph = document.createElement("p");
    const paragraphs = [paragraph];
    for (let i = 0; i <= words.length; i++) {
      if (i > 0 && i < words.length && words[i].start - words[i - 1].end > PARAGRAPH_GAP_SECONDS) {
        paragraph = document.createElement("p");
        paragraphs.push(paragraph);
      }
      for (const k of before.get(i) ?? []) {
        const chip = document.createElement("span");
        chip.className = "transcript-pause";
        chip.dataset.p = String(k);
        chip.textContent = `${(pauses[k].end - pauses[k].start).toFixed(1)} s`;
        chip.title = "Pause: click to cut or restore";
        paragraph.append(chip, " ");
        pauseEls[k] = chip;
      }
      if (i === words.length) break;
      const el = document.createElement("span");
      el.className = isFiller(words[i].text) ? "transcript-word is-filler" : "transcript-word";
      el.dataset.i = String(i);
      el.textContent = words[i].text;
      paragraph.append(el, " ");
      wordEls.push(el);
    }
    doc.replaceChildren(...paragraphs);
    syncCurrent();
  }

  function update() {
    const sel = selection();
    wordEls.forEach((el, i) => {
      el.classList.toggle("is-cut", cutWords.has(i));
      el.classList.toggle("is-selected", !!sel && i >= sel[0] && i <= sel[1]);
    });
    pauseEls.forEach((el, k) => el.classList.toggle("is-cut", cutPauses.has(k)));
    undoBtn.disabled = !history.length;
    restoreBtn.disabled = !cutWords.size && !cutPauses.size;

    const fillers = words.filter((w, i) => isFiller(w.text) && !cutWords.has(i)).length;
    const anyFillers = words.some((w) => isFiller(w.text));
    fillersBtn.disabled = !fillers;
    fillersBtn.innerHTML = `${uiIcon("scissors")}${fillers ? `Cut ${plural(fillers, "filler")}` : anyFillers ? "Fillers cut" : "No fillers found"}`;
    const openPauses = pauses.length - cutPauses.size;
    pausesBtn.disabled = !openPauses;
    pausesBtn.innerHTML = `${uiIcon("scissors")}${openPauses ? `Cut ${plural(openPauses, "pause")}` : pauses.length ? "Pauses cut" : levels ? "No long pauses" : "Pauses: transcribe here"}`;

    const picked = selectedIndices();
    const allCut = picked.length > 0 && picked.every((i) => cutWords.has(i));
    toggleBtn.disabled = !picked.length;
    toggleBtn.innerHTML = `${uiIcon(allCut ? "undo" : "scissors")}${allCut ? "Restore" : "Cut"} ${picked.length > 1 ? plural(picked.length, "word") : "selection"}`;
    sentenceBtn.disabled = !picked.length;

    const duration = deps.getDuration();
    const ranges = rangesNow();
    if (!ranges) {
      summary.textContent = `${plural(words.length, "word")}. Nothing cut yet.`;
    } else {
      const kept = ranges.reduce((sum, r) => sum + r.end - r.start, 0);
      const parts = [cutWords.size && plural(cutWords.size, "word"), cutPauses.size && plural(cutPauses.size, "pause")].filter(Boolean);
      summary.textContent = `Cut ${parts.join(" and ")}: keeps ${formatDuration(kept)} of ${formatDuration(duration)} (−${formatDuration(duration - kept)}) in ${plural(ranges.length, "section")}.`;
    }
  }

  /** Scrolls the transcript box (not the page) so the element is visible. */
  function keepInView(el: HTMLElement | undefined) {
    if (!el) return;
    const top = el.offsetTop;
    if (top < doc.scrollTop || top + el.offsetHeight > doc.scrollTop + doc.clientHeight) {
      doc.scrollTop = Math.max(0, top - doc.clientHeight / 3);
    }
  }

  function seekTo(i: number) {
    media.currentTime = words[i].start;
  }

  function select(from: number, to = from) {
    anchor = from;
    focus = to;
    update();
  }

  function toggleSelection() {
    const picked = selectedIndices();
    if (!picked.length) return;
    const allCut = picked.every((i) => cutWords.has(i));
    edit(
      () => picked.forEach((i) => (allCut ? cutWords.delete(i) : cutWords.add(i))),
      `${allCut ? "Restored" : "Cut"} ${plural(picked.length, "word")}.`,
    );
  }

  const wordIndex = (target: EventTarget | null) => {
    const el = (target as HTMLElement | null)?.closest?.<HTMLElement>(".transcript-word");
    return el ? Number(el.dataset.i) : -1;
  };

  doc.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement;
    const chip = target.closest<HTMLElement>(".transcript-pause");
    if (chip) {
      e.preventDefault();
      const k = Number(chip.dataset.p);
      const cut = cutPauses.has(k);
      edit(() => (cut ? cutPauses.delete(k) : cutPauses.add(k)), cut ? "Pause restored." : "Pause cut.");
      return;
    }
    const i = wordIndex(target);
    if (i < 0) return;
    e.preventDefault(); // no native text selection; focus the box for the keys instead
    doc.focus({ preventScroll: true });
    if (e.shiftKey && anchor >= 0) {
      focus = i;
      update();
      return;
    }
    select(i);
    seekTo(i);
    dragging = e.pointerType === "mouse";
  });
  doc.addEventListener("pointerover", (e) => {
    if (!dragging) return;
    const i = wordIndex(e.target);
    if (i >= 0 && i !== focus) {
      focus = i;
      update();
    }
  });
  const endDrag = () => (dragging = false);
  doc.addEventListener("pointerup", endDrag);
  doc.addEventListener("pointerleave", (e) => {
    if (!(e.buttons & 1)) endDrag();
  });
  doc.addEventListener("dblclick", (e) => {
    const i = wordIndex(e.target);
    if (i >= 0) select(...sentenceAround(words, i));
  });
  doc.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
      return;
    }
    if (!words.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      // Shift moves the selection's end; otherwise leave the selection from its edge in that direction
      const from = e.shiftKey ? focus : step > 0 ? Math.max(anchor, focus) : Math.min(anchor, focus);
      const next = anchor < 0 ? (step > 0 ? 0 : words.length - 1) : Math.min(words.length - 1, Math.max(0, from + step));
      if (e.shiftKey && anchor >= 0) {
        focus = next;
        update();
      } else {
        select(next);
        seekTo(next);
      }
      keepInView(wordEls[focus]);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      toggleSelection();
    } else if (e.key === "Escape" && anchor >= 0) {
      anchor = focus = -1;
      update();
    }
  });

  toggleBtn.addEventListener("click", toggleSelection);
  sentenceBtn.addEventListener("click", () => {
    if (anchor < 0) return;
    const [first] = sentenceAround(words, Math.min(anchor, focus));
    const [, last] = sentenceAround(words, Math.max(anchor, focus));
    select(first, last);
  });
  fillersBtn.addEventListener("click", () => {
    const fillers = words.flatMap((w, i) => (isFiller(w.text) ? [i] : []));
    edit(() => fillers.forEach((i) => cutWords.add(i)), `Cut ${plural(fillers.length, "filler")}.`);
  });
  pausesBtn.addEventListener("click", () => {
    edit(() => pauses.forEach((_, k) => cutPauses.add(k)), `Cut ${plural(pauses.length, "pause")}.`);
  });
  undoBtn.addEventListener("click", undo);
  restoreBtn.addEventListener("click", () =>
    edit(() => {
      cutWords.clear();
      cutPauses.clear();
    }, "Everything restored."),
  );

  function findAllPauses() {
    const spans = [...cutPauses].map((k) => pauses[k]);
    pauses = levels ? findPauses(levels, Number(pauseMin.value)) : [];
    cutPauses = pauseIndicesFor(spans);
  }
  pauseMin.addEventListener("input", () => {
    if (!words.length) return;
    findAllPauses();
    renderDoc();
    update();
    apply();
  });
  padding.addEventListener("input", () => {
    if (!words.length) return;
    update();
    apply();
  });

  // --- Following playback ---
  function syncCurrent() {
    const t = media.currentTime;
    let lo = 0;
    let hi = words.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (words[mid].start <= t) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    const index = found >= 0 && t < words[found].end + 0.05 ? found : -1;
    if (index === current) return;
    wordEls[current]?.classList.remove("is-current");
    wordEls[index]?.classList.add("is-current");
    current = index;
    if (!media.paused && !dragging) keepInView(wordEls[index]);
  }
  let raf = 0;
  const tick = () => {
    syncCurrent();
    raf = media.paused ? 0 : requestAnimationFrame(tick);
  };
  media.addEventListener("play", () => {
    if (!raf) raf = requestAnimationFrame(tick);
  });
  for (const event of ["seeked", "timeupdate"]) media.addEventListener(event, () => words.length && syncCurrent());

  // --- Transcription ---
  function setRunning(on: boolean) {
    running = on;
    transcribeBtn.disabled = on;
    cancelBtn.hidden = !on;
    progress.hidden = !on;
    modelSelect.disabled = languageSelect.disabled = on;
  }

  function load(nextWords: CaptionWord[], nextLevels: Float32Array | null) {
    if (applied) deps.applyRanges(null);
    applied = false;
    words = nextWords;
    levels = nextLevels;
    cutWords = new Set();
    cutPauses = new Set();
    history = [];
    anchor = focus = -1;
    findAllPauses();
    results.hidden = !words.length;
    renderDoc();
    update();
  }

  async function run() {
    const input = deps.getInput();
    if (!input || running) return;
    const mine = generation;
    const isCancelled = () => cancelRequested || mine !== generation;
    cancelRequested = false;
    setRunning(true);
    progress.removeAttribute("value");
    const started = performance.now();
    let captured: Float32Array | null = null;
    try {
      const track = await input.getPrimaryAudioTrack();
      if (isCancelled()) return;
      if (!track) throw new Error("This video has no audio to transcribe.");
      if (!(await track.canDecode())) throw new Error("This browser can't decode this video's audio.");
      const result = await transcribe(track, {
        model: modelSelect.value as WhisperModelId,
        language: languageSelect.value || null,
        isCancelled,
        onProgress: (message, fraction) => {
          if (isCancelled()) return;
          status.textContent = message;
          if (fraction !== undefined) progress.value = fraction;
          else progress.removeAttribute("value");
        },
        onAudio: (pcm, rate) => (captured = loudnessEnvelope(pcm, rate)),
      });
      if (mine !== generation) return;
      if (!result || cancelRequested) {
        status.textContent = "Transcription cancelled.";
        return;
      }
      load(result, captured);
      deps.onTranscribed?.(words, levels);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      status.textContent = words.length ? `Transcribed ${plural(words.length, "word")} in ${seconds}s.` : "No speech found.";
      logger.log(`✂️ Transcript for editing: ${words.length} words, ${pauses.length} pauses, in ${seconds}s.`);
    } catch (err) {
      logger.error("Transcription for editing failed:", err);
      if (mine === generation) status.textContent = `Transcription failed: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      if (mine === generation) setRunning(false);
    }
  }
  transcribeBtn.addEventListener("click", () => void run());
  cancelBtn.addEventListener("click", () => {
    cancelRequested = true;
    status.textContent = "Cancelling…";
  });

  function reset() {
    generation++;
    cancelRequested = true;
    applied = false;
    words = [];
    levels = null;
    pauses = [];
    cutWords = new Set();
    cutPauses = new Set();
    history = [];
    anchor = focus = -1;
    wordEls = [];
    pauseEls = [];
    doc.replaceChildren();
    results.hidden = true;
    status.textContent = "";
    setRunning(false);
  }

  return {
    reset,
    hasTranscript: () => words.length > 0,
    /** Takes a transcript made elsewhere (Captions), unless this panel has one or is transcribing. */
    useTranscript(nextWords: CaptionWord[], nextLevels: Float32Array | null) {
      if (running || words.length || !nextWords.length) return false;
      load(nextWords, nextLevels);
      status.textContent = "Using the transcript from Captions.";
      return true;
    },
  };
}

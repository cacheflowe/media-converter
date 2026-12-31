// Timeline workspace: clips on one strip, played straight through without
// joining them first, then exported once from the originals or handed to the editor.
import type { Input } from "mediabunny";
import type { CaptionCue } from "./captions";
import type { SavedCaptionStyle } from "./captionStyle";
import { logger } from "./logger";
import { copyParts, planCopy, type CopyPart } from "./losslessCopy";
import type { Project } from "./project";
import type { AutosaveSource, ProjectContent } from "./projectAutosave";
import { pickLinkedFiles, takeDroppedFiles } from "./projectStore";
import { showSectionExports, type SectionExport } from "./sectionResults";
import { createSequenceOutput } from "./sequenceOutput";
import { formatBytes, formatDuration } from "./shared";
import { loadFilmstripForFile, type TimelinePaint } from "./timelineBackgrounds";
import { createTimelineCaptionPanel } from "./timelineCaptionPanel";
import type { ClipCaptions } from "./timelineCaptions";
import {
  createHistory, cropPiece, duplicatePiece, MIN_PIECE, movePiece, newPiece, pieceLength, pieceOffsets, removePiece, splitPiece, trimPiece,
  type TimelinePiece,
} from "./timelineEdit";
import { croppedSize, shownArea, type PieceCrop } from "./timelineCrop";
import { createTimelineCropPanel } from "./timelineCropPanel";
import { createTimelinePlayer } from "./timelinePlayer";
import { createSoundMixer, newSound, openSound, placeSound, type SoundMedia, type TimelineSound } from "./timelineSound";
import { createTimelineSoundPanel } from "./timelineSoundPanel";
import { createTimelineVoice, type cleanAudio } from "./timelineVoice";
import type { ToolkitRoot } from "./toolkitCore";
import { transcribeTrack } from "./transcribe";
import { createClipStrip } from "./uiClipStrip";
import { uiIcon } from "./uiKit";
import { formatTimecode } from "./uiTimeline";
import { exportVideoSequence, inspectSequenceClip, type SequenceClip } from "./videoSequence";

export type TimelineStart = { file: File; start?: number; end?: number };

export type TimelineWorkflowOptions = {
  root: ToolkitRoot;
  /** Leaves for the batch, or for the editor with a single video. */
  onLeave: (files: File[]) => void;
  /** Opens the joined video in the editor, or returns to it when that file is already open there. */
  onEdit: (file: File, captions: CaptionCue[], captionStyle: SavedCaptionStyle) => Promise<void>;
  /** The clips or cuts changed (for autosave). */
  onChange: () => void;
  /** Whether to pick files with a link back to them, where the browser can. */
  linkFiles: () => boolean;
  /** Speech to text; replaced in tests. */
  transcribe?: typeof transcribeTrack;
  /** Voice cleanup of one clip; replaced in tests. */
  clean?: typeof cleanAudio;
};

/** What undo steps through: the cuts, captions and sound together. */
type Edit = {
  pieces: TimelinePiece[];
  captions: ClipCaptions;
  sounds: TimelineSound[];
  /** Volume of the clips' own sound, 0 to 1. */
  volume: number;
};
const EMPTY: Edit = { pieces: [], captions: new Map(), sounds: [], volume: 1 };

const AUDIO_NAME = /\.(mp3|wav|m4a|flac|ogg|opus|aac|weba)$/i;
/** How loud added audio starts out when the clips have sound of their own. */
const BED_VOLUME = 0.5;

/** The joined file is encoded again on the final export, so lose as little as possible here. */
const EDIT_QUALITY = 5;
/** The preview is drawn at no more than this many pixels on its long side. */
const PREVIEW_SIDE = 1280;

const ms = (seconds: number) => Math.round(seconds * 1000) / 1000;
/** Whole milliseconds, which keeps the backup small. */
const roundCue = ({ start, end, words }: CaptionCue): CaptionCue => ({
  start: ms(start), end: ms(end), words: words.map((word) => ({ text: word.text, start: ms(word.start), end: ms(word.end) })),
});

export function createTimelineWorkflow(options: TimelineWorkflowOptions) {
  const get = <T extends HTMLElement>(id: string) => {
    const element = options.root.getElementById(`timeline-${id}`);
    if (!element) throw new Error(`Missing timeline control #timeline-${id}.`);
    return element as T;
  };
  const workspace = get<HTMLElement>("workspace");
  const editor = get<HTMLElement>("editor");
  const stage = get<HTMLCanvasElement>("stage");
  const playButton = get<HTMLButtonElement>("play");
  const timeLabel = get<HTMLElement>("time");
  const status = get<HTMLElement>("status");
  const currentLabel = get<HTMLElement>("current");
  const progress = get<HTMLProgressElement>("progress");
  const cancelButton = get<HTMLButtonElement>("cancel");
  const filesInput = get<HTMLInputElement>("files");
  const soundInput = get<HTMLInputElement>("sound-files");
  const editButton = get<HTMLButtonElement>("edit");
  const exportButton = get<HTMLButtonElement>("export");
  const resetNote = get<HTMLElement>("reset-note");
  const result = get<HTMLElement>("result");
  const resultVideo = get<HTMLVideoElement>("output");
  const download = get<HTMLAnchorElement>("download");
  const fileRows = get<HTMLElement>("files-list");
  const copyNote = get<HTMLElement>("copy-note");
  const copySkips = get<HTMLElement>("copy-skips");
  const output = createSequenceOutput(options.root, "timeline");

  const history = createHistory<Edit>(EMPTY);
  /** Every clip opened here. Kept while the timeline is open: undo can bring a deleted one back. */
  let clips: SequenceClip[] = [];
  let soundFiles: SoundMedia[] = [];
  const paints = new WeakMap<SequenceClip, TimelinePaint>();
  let current = 0;
  let busy: AbortController | null = null;
  let edited = false;
  const resultUrls: string[] = [];
  /** The joined file for the editor, valid until a cut or setting changes. */
  let editFile: File | null = null;
  let openedInEditor = false;
  let session = new AbortController();

  const pieces = () => history.get().pieces;

  const player = createTimelinePlayer({
    canvas: stage,
    onTime: showTime,
    onState: (playing) => {
      playButton.innerHTML = `${uiIcon(playing ? "pause" : "play")}${playing ? "Pause" : "Play"}`;
    },
    onReport: () => {},
    onError: report,
  });

  const strip = createClipStrip({
    label: "Timeline: scroll to move through the video",
    minLength: MIN_PIECE,
    onGrab: () => player.pause(),
    onScrub: (time) => void player.seek(time),
    onSelect: (index) => {
      if (busy) return;
      if (index !== current) void player.seek(pieceOffsets(pieces())[index]);
    },
    onTrim: (index, edge, time, final) => {
      if (busy) return;
      const piece = pieces()[index];
      if (!final) {
        void player.showFrame(piece.clip, edge === "end" ? time - 0.02 : time, { crop: cropOf(piece) });
        captions.clear();
        currentLabel.textContent = `Clip ${edge}: ${formatTimecode(time)} of “${piece.clip.file.name}”`;
        return;
      }
      const next = trimPiece(pieces(), index, edge, time);
      const offset = pieceOffsets(next)[index];
      const at = edge === "start" ? offset : offset + pieceLength(next[index]) - 0.02;
      if (next[index].start === piece.start && next[index].end === piece.end) {
        void player.seek(at);
        return;
      }
      commit(next, at, "", `trim-${edge}-${piece.id}`);
    },
    onMove: move,
    lanes: {
      captions: {
        itemLabel: "Caption",
        onSelect: (index) => !busy && captions.open(index),
        onTrim: (index, edge, time, final) => captions.retime(index, edge, time, final),
        onDelete: (index) => captions.remove(index),
      },
      // The panel is made after the strip it draws on
      sounds: {
        itemLabel: "Added audio",
        onSelect: (index) => sounds.lane.onSelect(index),
        onTrim: (index, edge, time, final) => sounds.lane.onTrim(index, edge, time, final),
        onMove: (index, time, final) => sounds.lane.onMove(index, time, final),
        onDelete: (index) => sounds.lane.onDelete(index),
      },
    },
  });
  get("strip").append(strip.element);

  const captions = createTimelineCaptionPanel({
    root: options.root,
    stage,
    strip,
    player,
    getPieces: pieces,
    getCaptions: () => history.get().captions,
    store(next, how) {
      const state = { ...history.get(), captions: next };
      if (how === "push") history.push(state);
      else if (how === "replace") history.replace(state);
      else history.drop();
      changed();
      // The clips are the same, so playback and the playhead can stay as they are
      captions.update();
      sync();
    },
    isBusy: () => !!busy || strip.isHeld(),
    message,
    onStyle() {
      dropResults();
      if (edited) options.onChange();
      sync();
    },
    onRunning: sync,
    onPick() {
      sounds.close();
      crop.close();
    },
    transcribe: options.transcribe ?? transcribeTrack,
  });

  const sounds = createTimelineSoundPanel({
    root: options.root,
    strip,
    player,
    getSounds: () => history.get().sounds,
    getClipVolume: () => history.get().volume,
    store(change, how) {
      const state = { ...history.get(), ...change };
      if (how === "push") history.push(state);
      else history.replace(state);
      changed();
      setMix();
      sounds.update();
      sync();
    },
    preview(time, text) {
      const index = player.indexAt(time);
      const piece = pieces()[index];
      if (piece) void player.showFrame(piece.clip, Math.min(piece.start + time - player.getOffsets()[index], piece.end - 0.02));
      captions.clear();
      currentLabel.textContent = text;
    },
    onPick() {
      captions.close();
      crop.close();
    },
  });

  const crop = createTimelineCropPanel({
    root: options.root,
    stage,
    getPiece: () => pieces()[current],
    getAspect() {
      const { width, height } = outputSettings();
      return width / height;
    },
    store(piece, area, how, kind) {
      const state = { ...history.get(), pieces: cropPiece(pieces(), piece.id, area) };
      if (how === "push") history.push(state, kind);
      else history.replace(state);
      changed();
      cropsChanged();
    },
    applyToAll(area: PieceCrop | undefined) {
      history.push({ ...history.get(), pieces: pieces().reduce((list, piece) => cropPiece(list, piece.id, area), pieces()) });
      changed();
      cropsChanged();
      message(area ? "Every clip is cropped like this one." : "Every clip shows its whole picture.");
    },
    onToggle(redraw) {
      get("preview").classList.toggle("is-cropping", crop.isOpen());
      get("crop").setAttribute("aria-pressed", String(crop.isOpen()));
      player.setWhole(crop.isOpen());
      if (crop.isOpen()) {
        captions.close();
        sounds.close();
      }
      sizeStage();
      if (redraw) void player.seek(player.getTime());
    },
    message,
  });
  const cropOf = (piece: TimelinePiece) => {
    const { width, height } = outputSettings();
    return shownArea(piece.crop, piece.clip, width / height);
  };
  /** The pieces as they play: each with its crop for this output. */
  const segments = () => pieces().map((piece) => ({ clip: piece.clip, start: piece.start, end: piece.end, crop: cropOf(piece) }));
  /** The clips stay the same, so playback and the playhead can too. */
  function cropsChanged() {
    player.setSegments(segments());
    sync();
  }

  const voice = createTimelineVoice({
    root: options.root,
    getClips: () => (output.read().keepAudio ? [...new Set(pieces().map((piece) => piece.clip))] : []),
    onChange() {
      dropResults();
      if (edited) options.onChange();
      sync();
    },
    clean: options.clean,
  });

  /** Gives the player the current volumes and added sounds. */
  function setMix() {
    const { volume, sounds: added } = history.get();
    player.setMix(output.read().keepAudio ? volume : 0, added);
  }

  // --- Showing the state ---

  function message(text: string, error = false) {
    status.textContent = text;
    status.classList.toggle("sequence-error", error);
  }

  function report(error: unknown) {
    logger.error("Timeline failed:", error);
    message(error instanceof Error ? error.message : String(error), true);
  }

  function showTime(time: number) {
    timeLabel.textContent = `${formatTimecode(time, 1)} / ${formatTimecode(player.getDuration(), 1)}`;
    strip.setTime(time);
    captions.draw(time);
    const index = pieces().length ? player.indexAt(time) : 0;
    if (index !== current) {
      current = index;
      strip.setCurrent(index);
      describe();
      // Cropping is for one clip. What is under the playhead is about to be drawn
      crop.update();
    } else if (!player.isPlaying()) describe();
  }

  function describe() {
    const list = pieces();
    const piece = list[current];
    currentLabel.textContent = piece
      ? `Clip ${current + 1} of ${list.length}: “${piece.clip.file.name}”, ${formatTimecode(piece.start)} to ${formatTimecode(piece.end)} (${pieceLength(piece).toFixed(2)}s)${piece.crop ? ", cropped" : ""}`
      : "";
    get<HTMLButtonElement>("earlier").disabled = !!busy || current === 0;
    get<HTMLButtonElement>("later").disabled = !!busy || current >= list.length - 1;
  }

  function sync() {
    const empty = !pieces().length;
    const working = !!busy;
    workspace.classList.toggle("is-busy", working);
    strip.element.inert = working;
    output.fields.disabled = output.options.disabled = working;
    get("separate-row").hidden = pieces().length < 2;
    exportButton.textContent = isSeparate() ? `Export ${pieces().length} files` : "Export video";
    for (const id of ["play", "split", "crop", "duplicate"]) get<HTMLButtonElement>(id).disabled = working || empty;
    get<HTMLButtonElement>("delete").disabled = working || pieces().length < 2;
    for (const id of ["add", "sound-add", "to-batch"]) get<HTMLButtonElement>(id).disabled = working;
    get<HTMLButtonElement>("undo").disabled = working || !history.canUndo();
    get<HTMLButtonElement>("redo").disabled = working || !history.canRedo();
    captions.setLocked(working);
    sounds.setLocked(working || empty);
    voice.setLocked(working);
    // Exporting now would leave out the captions still being made
    exportButton.disabled = editButton.disabled = working || empty || captions.isRunning();
    get("to-batch").textContent = usedFiles().length === 1 ? "Editor" : "Batch";
    editButton.textContent = editFile && openedInEditor ? "Return to the editor" : "Continue to edit";
    resetNote.hidden = !openedInEditor || !!editFile;
    cancelButton.hidden = progress.hidden = !working;
    output.describe(clips[0] && firstSize(), isSeparate() && output.matchesClip()
      ? "Clips of another shape get a file of their own size." : "Other shapes fit inside black bars, unless you crop them.");
    if (!working) void describeCopy();
    describe();
  }

  /** "Match first clip" means the first one on the timeline, and its crop if that has its own shape. */
  function firstSize(): { width: number; height: number } | undefined {
    const first = pieces()[0];
    return first?.crop?.free ? croppedSize(first.crop, first.clip) : first?.clip ?? clips[0];
  }
  const outputSettings = () => output.read(firstSize());

  /** The preview has the output's shape, so it shows what will be exported; or the clip's own while cropping. */
  function sizeStage() {
    const { width, height } = crop.isOpen() ? pieces()[current].clip : outputSettings();
    if (!width || !height) return;
    const scale = Math.min(1, PREVIEW_SIDE / Math.max(width, height));
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
    if (stage.width === w && stage.height === h) return;
    [stage.width, stage.height] = [w, h];
  }

  /** Shows the pieces and puts the playhead at `time`. */
  function render(time = player.getTime()) {
    player.setSegments(segments());
    setMix();
    strip.setClips(pieces().map((piece) => ({
      id: piece.id,
      label: piece.clip.file.name,
      start: piece.start,
      end: piece.end,
      min: piece.clip.firstTimestamp,
      max: piece.clip.duration,
      thumbnail: piece.clip.thumbnail,
      paint: paints.get(piece.clip),
    })));
    current = pieces().length ? player.indexAt(Math.min(Math.max(0, time), player.getDuration())) : 0;
    crop.update();
    if (pieces().length) sizeStage();
    void player.seek(time);
    strip.setCurrent(current);
    crop.update();
    captions.update();
    sounds.update();
    voice.update();
    sync();
  }

  function dropResults() {
    resultVideo.pause();
    resultVideo.removeAttribute("src");
    resultVideo.load();
    download.removeAttribute("href");
    resultUrls.splice(0).forEach((url) => URL.revokeObjectURL(url));
    editFile = null;
    fileRows.replaceChildren();
    result.hidden = true;
  }

  function changed() {
    edited = true;
    dropResults();
    options.onChange();
  }

  // --- Editing ---

  function commit(next: TimelinePiece[], time: number, text: string, kind = "") {
    history.push({ ...history.get(), pieces: next }, kind);
    changed();
    message(text);
    render(time);
  }

  function split() {
    const time = player.getTime();
    const next = splitPiece(pieces(), current, time);
    if (!next) {
      message("Move the playhead further into the clip to split it.");
      return;
    }
    commit(next, time, "Split.");
  }

  function move(from: number, to: number) {
    if (busy || to < 0 || to >= pieces().length || from === to) return;
    const next = movePiece(pieces(), from, to);
    commit(next, pieceOffsets(next)[to], `Moved to position ${to + 1} of ${next.length}.`);
  }

  function remove() {
    if (pieces().length < 2) return;
    const next = removePiece(pieces(), current);
    commit(next, pieceOffsets(next)[current] ?? Infinity, "Deleted. Undo brings it back.");
  }

  function duplicate() {
    if (!pieces().length) return;
    const next = duplicatePiece(pieces(), current);
    commit(next, pieceOffsets(next)[current + 1], "Duplicated.");
  }

  function step(back: boolean) {
    if (busy || !(back ? history.canUndo() : history.canRedo())) return;
    const time = player.getTime();
    captions.forgetTyping();
    if (back) history.undo();
    else history.redo();
    changed();
    message(back ? "Undone." : "Redone.");
    render(time);
  }

  // --- Clips ---

  /** Opens files one after another. Nothing is kept when one fails or it's canceled. */
  async function open<T extends { input: Input }>(
    files: File[], signal: AbortSignal, what: string, openOne: (file: File, signal: AbortSignal) => Promise<T>,
  ): Promise<T[]> {
    const opened: T[] = [];
    try {
      for (const [index, file] of files.entries()) {
        message(`Reading ${what} ${index + 1} of ${files.length}: ${file.name}`);
        opened.push(await openOne(file, signal));
      }
      signal.throwIfAborted();
      return opened;
    } catch (error) {
      opened.forEach(({ input }) => input.dispose());
      throw error;
    }
  }

  /** Runs one long task at a time, with Cancel. False when it was canceled or failed (already reported). */
  async function work(task: (signal: AbortSignal) => Promise<void>, canceled: string): Promise<boolean> {
    if (busy) return false;
    const controller = (busy = new AbortController());
    player.pause();
    crop.close();
    progress.removeAttribute("value");
    sync();
    try {
      await task(controller.signal);
      return true;
    } catch (error) {
      if (busy === controller) {
        if (controller.signal.aborted) message(canceled);
        else report(error);
      }
      return false;
    } finally {
      if (busy === controller) {
        busy = null;
        sync();
      }
    }
  }

  /** Puts opened clips on the timeline's books and reads their filmstrips, one at a time. */
  function adopt(added: SequenceClip[]) {
    clips.push(...added);
    const { signal } = session;
    void (async () => {
      for (const clip of added) {
        const paint = await loadFilmstripForFile(clip.file, signal);
        if (signal.aborted) return;
        if (!paint) continue;
        paints.set(clip, paint);
        refreshStrip();
      }
    })();
  }

  /** New pictures only: leaves the playhead and playback alone. */
  function refreshStrip() {
    strip.setPaints((id) => {
      const piece = pieces().find((other) => other.id === id);
      return piece && paints.get(piece.clip);
    });
  }

  async function addClips(files: File[]) {
    if (!files.length) return;
    const first = !clips.length;
    await work(async (signal) => {
      const added = await open(files, signal, "clip", inspectSequenceClip);
      const at = player.getDuration();
      adopt(added);
      const next = [...pieces(), ...added.map((clip) => newPiece(clip))];
      if (first) history.reset({ ...EMPTY, pieces: next });
      else {
        history.push({ ...history.get(), pieces: next });
        changed();
      }
      message(first ? "Clips ready. Press Play to watch them through." : `Added ${added.length} clip${added.length === 1 ? "" : "s"} at the end.`);
      render(first ? 0 : at);
    }, "Canceled. The timeline is unchanged.");
  }

  function adoptSounds(added: SoundMedia[]) {
    soundFiles.push(...added);
    void sounds.readWaves(added, session.signal);
  }

  /** Puts audio files at the playhead, one after another. */
  async function addSounds(files: File[]) {
    if (!files.length || !pieces().length) return;
    const time = player.getTime();
    await work(async (signal) => {
      const added = await open(files, signal, "audio file", openSound);
      const duration = player.getDuration();
      const volume = output.read().keepAudio && pieces().some((piece) => piece.clip.hasAudio) ? BED_VOLUME : 1;
      // After playing to the end, the start is what's meant
      let at = time > duration - 0.05 ? 0 : time;
      const next = added.map((media) => {
        const sound = placeSound(newSound(media, { volume }), at, duration);
        at = sound.at + media.duration;
        // Music that is cut off by the end of the video fades out there
        return at > duration ? { ...sound, fadeOut: Math.min(1, duration - sound.at) } : sound;
      });
      adoptSounds(added);
      history.push({ ...history.get(), sounds: [...history.get().sounds, ...next] });
      changed();
      message(`Added ${added.length === 1 ? `“${added[0].file.name}”` : `${added.length} audio files`}. Hold and drag it under the clips to move it.`);
      render(time);
      sounds.pick(next[0].id);
    }, "Canceled. The timeline is unchanged.");
  }

  async function choose(input: HTMLInputElement, accept: string, description: string, add: (files: File[]) => Promise<void>) {
    if (options.linkFiles()) {
      try {
        const files = await pickLinkedFiles({ [accept]: [] }, description);
        if (files) await add(files);
        return;
      } catch (error) {
        logger.warn("The linked file chooser isn't available here:", error);
      }
    }
    input.click();
  }

  // --- Export ---

  async function join(quality?: number): Promise<{ file: File; loud: boolean } | null> {
    let file: File | null = null;
    const settings = outputSettings();
    let loud = false;
    await work(async (signal) => {
      message("Starting…");
      await voice.finish(signal, message);
      const { sounds: added, volume } = history.get();
      const mixer = added.length || (settings.keepAudio && volume !== 1) ? createSoundMixer(added, volume, player.getDuration()) : null;
      progress.value = 0;
      file = await exportVideoSequence(
        pieces().map((piece) => ({ ...piece.clip, start: piece.start, end: piece.end, crop: cropOf(piece) })),
        quality ? { ...settings, quality } : settings,
        signal,
        (fraction, text) => {
          if (signal.aborted) return;
          progress.value = fraction;
          message(`${text} (${Math.round(fraction * 100)}%)`);
        },
        // For the editor they come along separately, still editable
        quality ? null : captions.getBurnIn(),
        mixer,
      );
      signal.throwIfAborted();
      loud = !!mixer?.wasLoud();
    }, "Canceled. The timeline is unchanged.");
    return file && { file, loud };
  }

  const isSeparate = () => output.isSeparate() && pieces().length > 1;
  const cuts = () => pieces().map(({ clip, start, end }) => ({ clip, start, end }));

  /** What a copy leaves out, because it only exists once the video is encoded again. */
  function notCopied(): string[] {
    const { sounds: added, volume } = history.get();
    const { keepAudio, width, height } = outputSettings();
    const heard = keepAudio && pieces().some((piece) => piece.clip.hasAudio);
    return [
      captions.getBurnIn() && "burned-in captions",
      pieces().some((piece) => piece.crop) && "crops",
      !output.matchesClip() && pieces().some(({ clip }) => clip.width !== width || clip.height !== height) && "the output size",
      added.length > 0 && "added audio",
      heard && volume !== 1 && "the clips' volume",
      heard && voice.isOn() && "voice cleanup",
    ].filter((item) => item !== false && item !== null);
  }

  let copyCheck = 0;
  /** Says what copying does to these cuts, before exporting. */
  async function describeCopy() {
    const check = ++copyCheck;
    const on = output.isCopy() && pieces().length > 0;
    copyNote.hidden = !on;
    const skipped = on ? notCopied() : [];
    copySkips.hidden = !skipped.length;
    copySkips.textContent = `Not in the copy, because they need re-encoding: ${skipped.join(", ")}.`;
    if (!on) return;
    let text: string;
    let failed = false;
    try {
      const extra = (await planCopy(cuts(), !isSeparate())).flatMap((part) => part.extra);
      const total = extra.reduce((sum, { seconds }) => sum + seconds, 0);
      const list = extra.slice(0, 4).map(({ index, seconds }) => `clip ${index + 1} by ${seconds.toFixed(2)} s`).join(", ");
      text = extra.length
        ? `A copy can only start at certain frames, so some clips start earlier than your cut: ${list}${extra.length > 4 ? ` and ${extra.length - 4} more` : ""} (${total.toFixed(2)} s in all).`
        : "Every clip starts exactly at your cut.";
    } catch (error) {
      text = error instanceof Error ? error.message : String(error);
      failed = true;
    }
    if (check !== copyCheck) return;
    copyNote.textContent = text;
    copyNote.classList.toggle("sequence-error", failed);
  }

  /** `data`: the contents, for the ZIP when there are several. */
  type Exported = { file: File; index: number; start: number; end: number; data?: Uint8Array };

  function showProgress(signal: AbortSignal, fraction: number, text: string) {
    if (signal.aborted) return;
    progress.value = fraction;
    message(`${text} (${Math.round(fraction * 100)}%)`);
  }

  /** Copies the cuts into one file, or one each. */
  async function copyFiles(signal: AbortSignal): Promise<Exported[]> {
    const separate = isSeparate();
    const parts = await planCopy(cuts(), !separate);
    const jobs: CopyPart[][] = separate ? parts.map((part) => [part]) : [parts];
    const { keepAudio } = output.read();
    const files: Exported[] = [];
    for (const [index, job] of jobs.entries()) {
      const name = `${job[0].clip.file.name.replace(/\.[^.]+$/, "")}_${separate ? "clip" : "joined"}`;
      const file = await copyParts(job, { keepAudio, name }, signal, (fraction) =>
        showProgress(signal, (index + fraction) / jobs.length, separate ? `Copying clip ${index + 1}/${jobs.length}` : "Copying"));
      files.push({ file, index, start: job[0].start, end: job[0].end });
    }
    return files;
  }

  /** Encodes every clip into a file of its own, looking and sounding as it does on the timeline. */
  async function encodeFiles(signal: AbortSignal): Promise<{ files: Exported[]; loud: boolean }> {
    await voice.finish(signal, message);
    const { sounds: added, volume } = history.get();
    const shared = outputSettings();
    const mixer = added.length || (shared.keepAudio && volume !== 1) ? createSoundMixer(added, volume, player.getDuration()) : null;
    const burnIn = captions.getBurnIn();
    const list = pieces();
    const offsets = pieceOffsets(list);
    const files: Exported[] = [];
    for (const [index, piece] of list.entries()) {
      const at = offsets[index];
      // A crop that follows the output's shape was made for the first clip's
      const own = piece.crop?.free ? croppedSize(piece.crop, piece.clip) : piece.crop ? null : piece.clip;
      const settings = own ? output.read(own) : shared;
      const file = await exportVideoSequence(
        [{ ...piece.clip, start: piece.start, end: piece.end, crop: shownArea(piece.crop, piece.clip, settings.width / settings.height) }],
        settings,
        signal,
        (fraction) => showProgress(signal, (index + fraction) / list.length, `Exporting clip ${index + 1}/${list.length}`),
        burnIn && ((ctx, time, width, height) => burnIn(ctx, time + at, width, height)),
        mixer && { ...mixer, mix: (target, offset, abort) => mixer.mix(target, offset + at, abort) },
      );
      files.push({ file, index, start: piece.start, end: piece.end });
    }
    return { files, loud: !!mixer?.wasLoud() };
  }

  exportButton.addEventListener("click", async () => {
    dropResultsKeepingEdit();
    const copying = output.isCopy();
    let files: Exported[] = [];
    let loud = false;
    if (copying || isSeparate()) {
      await work(async (signal) => {
        message("Starting…");
        progress.value = 0;
        const made = copying ? { files: await copyFiles(signal), loud: false } : await encodeFiles(signal);
        // Everything is ready before editing unlocks, so the result always shows these cuts
        if (made.files.length > 1) for (const one of made.files) one.data = new Uint8Array(await one.file.arrayBuffer());
        signal.throwIfAborted();
        ({ files, loud } = made);
      }, "Canceled. The timeline is unchanged.");
    } else {
      const joined = await join();
      if (joined) {
        loud = joined.loud;
        files = [{ file: joined.file, index: 0, start: 0, end: player.getDuration() }];
      }
    }
    if (!files.length) return;
    showFiles(files);
    const skipped = copying ? notCopied() : [];
    message([
      files.length > 1 ? `Your ${files.length} files are ready to download.` : "Your video is ready to download.",
      skipped.length ? `Not in the copy: ${skipped.join(", ")}.` : "",
      loud ? "The sound is too loud in places and may crackle: turn a volume down in Sound, then export again." : "",
    ].filter(Boolean).join(" "));
  });

  function showFiles(files: Exported[]) {
    const label = get("download-label");
    const info = get("result-info");
    fileRows.hidden = files.length < 2;
    if (files.length > 1) {
      const list = pieces();
      const results: SectionExport[] = files.map(({ file, data, index, start, end }) => ({
        blob: file,
        data: data!,
        ext: file.name.split(".").pop()!,
        range: { start, end },
        index,
        source: list[index].clip.file.name,
      }));
      showSectionExports({
        results, sourceName: files[0].file.name.replace(/_[^_]*$/, ""), bySection: true, noun: "clip",
        anchor: download, anchorLabel: label, singleLabel: "Download video", sizeTag: info, list: fileRows, player: resultVideo, urls: resultUrls,
      });
    } else {
      const [{ file }] = files;
      const url = URL.createObjectURL(file);
      resultUrls.push(url);
      resultVideo.src = download.href = url;
      download.download = file.name;
      label.textContent = "Download video";
      const showInfo = (seconds: number) => { info.textContent = `${file.name} - ${formatBytes(file.size)}, ${formatDuration(seconds)}`; };
      showInfo(player.getDuration());
      // A copy can be a little longer than the timeline
      resultVideo.addEventListener("loadedmetadata", () => {
        if (resultVideo.src === url && Number.isFinite(resultVideo.duration)) showInfo(resultVideo.duration);
      }, { once: true });
    }
    result.hidden = false;
  }

  function dropResultsKeepingEdit() {
    const keep = editFile;
    dropResults();
    editFile = keep;
  }

  editButton.addEventListener("click", async () => {
    const file = editFile ?? (await join(EDIT_QUALITY))?.file;
    if (!file) return;
    editFile = file;
    editButton.disabled = true;
    player.pause();
    try {
      await options.onEdit(file, captions.getCues(), captions.style.save());
      openedInEditor = true;
      message("");
    } catch (error) {
      editFile = null;
      report(error);
    } finally {
      sync();
    }
  });

  // --- Controls ---

  playButton.addEventListener("click", () => {
    if (player.isPlaying()) player.pause();
    else {
      // Plays what will be exported
      crop.close(false);
      void player.play();
    }
  });
  get("crop").addEventListener("click", () => crop.toggle());
  get("crop-size").addEventListener("click", () => {
    const card = options.root.getElementById("panel-timeline-output") as HTMLDetailsElement;
    card.open = true;
    card.scrollIntoView({ block: "center" });
    get("size").focus({ preventScroll: true });
  });
  get("split").addEventListener("click", split);
  get("earlier").addEventListener("click", () => move(current, current - 1));
  get("later").addEventListener("click", () => move(current, current + 1));
  get("duplicate").addEventListener("click", duplicate);
  get("delete").addEventListener("click", remove);
  get("undo").addEventListener("click", () => step(true));
  get("redo").addEventListener("click", () => step(false));
  get("zoom-in").addEventListener("click", () => strip.zoomBy(1.5));
  get("zoom-out").addEventListener("click", () => strip.zoomBy(1 / 1.5));
  get("add").addEventListener("click", () => void choose(filesInput, "video/*", "Videos", addClips));
  get("sound-add").addEventListener("click", () => void choose(soundInput, "audio/*", "Audio", addSounds));
  for (const [input, add] of [[filesInput, addClips], [soundInput, addSounds]] as const) {
    input.addEventListener("change", () => {
      const files = Array.from(input.files ?? []);
      input.value = "";
      void add(files);
    });
  }
  cancelButton.addEventListener("click", () => {
    busy?.abort();
    message("Canceling…");
  });
  const usedFiles = () => [...new Set(pieces().map((piece) => piece.clip.file))];
  get("to-batch").addEventListener("click", () => {
    if (busy) return;
    if (edited && !confirm("Leave the timeline? Its cuts aren't carried over: the full clips open instead. To take them along, use Continue to edit.")) return;
    options.onLeave(usedFiles());
  });

  for (const fields of [output.fields, output.options]) for (const type of ["input", "change"]) fields.addEventListener(type, () => {
    dropResults();
    player.pause();
    setMix();
    if (type === "change") {
      if (edited) options.onChange();
      render();
    }
  });

  editor.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement;
    if (busy || event.defaultPrevented || event.altKey || target.closest("input, select, textarea")) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const onButton = !!target.closest("button") && !target.closest(".ui-clip-strip");
    if (command && key === "z") step(!event.shiftKey);
    else if (command && key === "y") step(false);
    else if (command) return;
    else if (key === " " && !onButton) playButton.click();
    else if (key === "s") split();
    else if (key === "c") crop.toggle();
    else if (key === "delete" || key === "backspace") remove();
    else if (key === "arrowleft" || key === "arrowright") {
      void player.seek(player.getTime() + (key === "arrowleft" ? -1 : 1) * (event.shiftKey ? 1 : 1 / 30));
    } else if (key === "home") void player.seek(0);
    else if (key === "end") void player.seek(Infinity);
    else return;
    event.preventDefault();
  });

  const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");
  editor.addEventListener("dragover", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (!busy) editor.classList.add("is-drop-target");
  });
  editor.addEventListener("dragleave", (event) => {
    if (!editor.contains(event.relatedTarget as Node | null)) editor.classList.remove("is-drop-target");
  });
  editor.addEventListener("drop", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    editor.classList.remove("is-drop-target");
    const files = takeDroppedFiles(event.dataTransfer!);
    const videos = files.filter((file) => file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(file.name));
    const audio = files.filter((file) => !videos.includes(file) && (file.type.startsWith("audio/") || AUDIO_NAME.test(file.name)));
    if (videos.length || audio.length) void addClips(videos).then(() => addSounds(audio));
    else message("Drop video or audio files here.", true);
  });

  // --- Saving and restoring ---

  const mediaIds = new WeakMap<Input, string>();

  /** What autosave stores. Files that only undo could bring back are included, so they stay available. */
  const autosave: AutosaveSource = {
    status: get("backup"),
    snapshot(newId): ProjectContent | null {
      if (!edited || !pieces().length) return null;
      const id = ({ input }: { input: Input }) => {
        if (!mediaIds.has(input)) mediaIds.set(input, newId());
        return mediaIds.get(input)!;
      };
      const state = history.get();
      return {
        screen: "timeline",
        media: [...clips, ...soundFiles].map((media) => ({ id: id(media), file: media.file, duration: media.duration })),
        pieces: pieces().map(({ clip, start, end, crop: area }) => ({ media: id(clip), start, end, ...(area ? { crop: area } : {}) })),
        trim: { enabled: true, active: current },
        output: output.save(),
        captions: clips.flatMap((clip) => {
          const cues = state.captions.get(clip);
          return cues ? [{ media: id(clip), cues: cues.map(roundCue) }] : [];
        }),
        captionStyle: captions.style.save(),
        sounds: state.sounds.map(({ media, at, start, end, volume, fadeIn, fadeOut }) =>
          ({ media: id(media), at: ms(at), start: ms(start), end: ms(end), volume, fadeIn, fadeOut })),
        clipVolume: state.volume,
        voice: voice.save(),
      };
    },
  };

  async function restore(project: Project, files: Map<string, File>): Promise<boolean> {
    dispose();
    return work(async (signal) => {
      const used = project.media.filter((media) => files.has(media.id) && project.pieces.some((piece) => piece.media === media.id));
      const opened = await open(used.map((media) => files.get(media.id)!), signal, "clip", inspectSequenceClip);
      const byId = new Map(used.map((media, index) => [media.id, opened[index]]));
      const restored = project.pieces.flatMap((piece) => {
        const clip = byId.get(piece.media);
        const made = clip && newPiece(clip, piece.start, piece.end, piece.crop);
        return made && pieceLength(made) > 0.001 ? [made] : [];
      });
      const heard = project.media.filter((media) => files.has(media.id) && project.sounds?.some((sound) => sound.media === media.id));
      let openedSounds: SoundMedia[] = [];
      try {
        openedSounds = await open(heard.map((media) => files.get(media.id)!), signal, "audio file", openSound);
      } catch (error) {
        opened.forEach((clip) => clip.input.dispose());
        throw error;
      }
      const soundById = new Map(heard.map((media, index) => [media.id, openedSounds[index]]));
      if (!restored.length) {
        [...opened, ...openedSounds].forEach(({ input }) => input.dispose());
        throw new Error("The saved cuts don't fit these videos.");
      }
      for (const [id, { input }] of [...byId, ...soundById]) mediaIds.set(input, id);
      adopt(opened);
      if (project.output) output.restore(project.output);
      if (project.voice) voice.restore(project.voice);
      if (project.captionStyle) captions.style.restore(project.captionStyle);
      const clipCaptions = new Map((project.captions ?? []).flatMap(({ media, cues }) => {
        const clip = byId.get(media);
        return clip ? [[clip, cues] as const] : [];
      }));
      history.reset({
        pieces: restored,
        captions: clipCaptions,
        sounds: (project.sounds ?? []).flatMap(({ media, ...fields }) => {
          const file = soundById.get(media);
          return file ? [newSound(file, fields)] : [];
        }),
        volume: project.clipVolume ?? 1,
      });
      edited = true;
      message("");
      render(pieceOffsets(restored)[project.trim.active] ?? 0);
      adoptSounds(openedSounds);
    }, "Canceled.");
  }

  function dispose() {
    session.abort();
    session = new AbortController();
    busy?.abort();
    busy = null;
    crop.close(false);
    player.dispose();
    history.reset(EMPTY);
    strip.setClips([]);
    captions.reset();
    voice.reset();
    sounds.pick(-1);
    [...clips, ...soundFiles].forEach(({ input }) => input.dispose());
    clips = [];
    soundFiles = [];
    current = 0;
    edited = openedInEditor = false;
    dropResults();
    message("");
    timeLabel.textContent = "";
    sync();
  }

  playButton.innerHTML = `${uiIcon("play")}Play`;
  sync();

  return {
    /** Starts a new timeline. Pass sections to keep cuts made elsewhere. */
    async start(from: TimelineStart[]) {
      dispose();
      const files = [...new Set(from.map(({ file }) => file))];
      await addClips(files);
      if (clips.length !== files.length || !from.some(({ start, end }) => start !== undefined || end !== undefined)) return;
      history.reset({ ...EMPTY, pieces: from.map(({ file, start, end }) => newPiece(clips[files.indexOf(file)], start, end)) });
      edited = true;
      options.onChange();
      render(0);
    },
    restore,
    dispose,
    autosave,
    pause: () => player.pause(),
    isBusy: () => !!busy,
  };
}

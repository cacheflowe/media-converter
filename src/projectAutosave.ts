// Saves the cuts made on the timeline or in the video editor while it's edited, and offers it
// again on the start screen (after a crash, a reload or going Home).
//
// - Saving starts with the first real edit, so just opening a video stores nothing.
// - Videos are linked where the browser allows it, otherwise copied once.
// - Without room for a copy the cuts are still saved, and the videos are asked for.
// - One project is kept. One tab at a time may save it (Web Locks).
import { ALL_FORMATS, BlobSource, Input } from "mediabunny";
import { logger } from "./logger";
import type { Project, ProjectMedia, ProjectPiece, ProjectScreen } from "./project";
import { createProjectStore, fileHandleFor, openLinkedFile, type ProjectStore } from "./projectStore";
import { formatBytes } from "./shared";
import type { ToolkitRoot } from "./toolkitCore";
import type { KeptParts } from "./keptParts";
import { mergeRanges } from "./trimController";

const SAVE_DELAY = 800;
const LOCK = "media-converter-project";
/** Room left free after copying a video, so the browser isn't filled up. */
const SPARE_BYTES = 100 * 1024 * 1024;

/** What there is to save right now. */
export type ProjectContent = {
  screen: ProjectScreen;
  media: { id: string; file: File; duration: number }[];
  pieces: ProjectPiece[];
  trim: Project["trim"];
  output?: Project["output"];
  captions?: Project["captions"];
  captionStyle?: Project["captionStyle"];
  sounds?: Project["sounds"];
  clipVolume?: Project["clipVolume"];
  voice?: Project["voice"];
};

/** The media a project shows or plays. Files that only undo could have brought back aren't. */
const isPlayed = (project: Project) => (media: ProjectMedia) =>
  isShown(project)(media) || !!project.sounds?.some((sound) => sound.media === media.id);
const isShown = (project: Project) => ({ id }: ProjectMedia) => project.pieces.some((piece) => piece.media === id);

/** A screen whose work can be saved. */
export type AutosaveSource = {
  /** Shows the backup state. */
  status: HTMLElement;
  /** The work as it is now, or null while there's nothing worth saving. `saved`: it has been saved before. */
  snapshot: (newId: () => string, saved: boolean) => ProjectContent | null;
};

type Session = {
  id: string;
  source: AutosaveSource;
  /** The last content written (or loaded); null until the first save. */
  saved: string | null;
  /** The media files last put into storage. */
  storedMedia: string | null;
  lock: Promise<(() => void) | null> | null;
};

export type ProjectAutosaveOptions = {
  root: ToolkitRoot;
  /** Opens saved work on the timeline. Null when it didn't open (already explained to the user). */
  open: (project: Project, files: Map<string, File>) => Promise<AutosaveSource | null>;
  store?: ProjectStore;
  /** Free space in bytes, or null when unknown. */
  freeSpace?: () => Promise<number | null>;
};

/**
 * The editor's side of autosave: one video and the parts of it that were kept.
 * Saved as a timeline, which is where it reopens.
 */
export function editorAutosaveSource(parts: Pick<KeptParts, "getRanges">, status: HTMLElement, file: File, duration: number): AutosaveSource {
  let id: string | undefined;
  return {
    status,
    snapshot(newId, saved) {
      const ranges = parts.getRanges();
      if (!saved && !ranges) return null;
      const media = (id ??= newId());
      return {
        screen: "timeline",
        media: [{ id: media, file, duration }],
        pieces: (ranges ?? [{ start: 0, end: duration }]).map(({ start, end }) => ({ media, start, end })),
        trim: { enabled: true, active: 0 },
      };
    },
  };
}

/** Work saved by Time Crop, before the timeline replaced it: its sections in time order, joined where they overlap. */
function asTimeline(project: Project): Project {
  if (project.screen === "timeline") return project;
  const pieces = project.media.flatMap(({ id }) =>
    mergeRanges(project.pieces.filter((piece) => piece.media === id)).map(({ start, end }) => ({ media: id, start, end })));
  return { ...project, screen: "timeline", pieces, trim: { enabled: true, active: 0 } };
}

export function createProjectAutosave(opts: ProjectAutosaveOptions) {
  const { root } = opts;
  const store = opts.store ?? createProjectStore();
  const freeSpace = opts.freeSpace ?? estimateFreeSpace;
  const card = root.getElementById("resume-project") as HTMLElement;
  const text = root.getElementById("resume-text") as HTMLElement;
  const resumeButton = root.getElementById("resume-open") as HTMLButtonElement;
  const chooseButton = root.getElementById("resume-choose") as HTMLButtonElement;
  const skipButton = root.getElementById("resume-skip") as HTMLButtonElement;
  const discardButton = root.getElementById("resume-discard") as HTMLButtonElement;
  const chooser = root.getElementById("resume-file") as HTMLInputElement;

  let session: Session | null = null;
  let offered: Project | null = null;
  /** Files of the offered project chosen by hand so far, by media id. */
  let chosen = new Map<string, File>();
  let timer = 0;
  let wantCard = true;
  // Writes run one at a time and in order. Files have their own queue: a long copy mustn't hold up the cuts.
  let writes: Promise<unknown> = Promise.resolve();
  let files: Promise<unknown> = Promise.resolve();

  // --- Saving ---

  const contentKey = (content: ProjectContent) =>
    JSON.stringify({ ...content, media: content.media.map(({ id }) => id) });
  const plural = (media: { type: string }[]) =>
    media.length === 1 ? "the video" : media.some(({ type }) => type.startsWith("audio/")) ? "the files" : "the videos";

  /** Follows the work on a screen that has just been opened. `id` when it continues a saved project. */
  function track(source: AutosaveSource, id = newId()) {
    session = { id, source, saved: null, storedMedia: null, lock: null };
    source.status.textContent = "";
  }

  function changed() {
    if (!session) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), SAVE_DELAY);
  }

  /** Writes the current work now, if it changed. */
  function flush(): Promise<void> {
    clearTimeout(timer);
    if (!session) return Promise.resolve();
    const current = session;
    // Read right away: the next video may replace the work before the write runs
    const content = current.source.snapshot(newId, current.saved !== null);
    if (!content) return Promise.resolve();
    const key = contentKey(content);
    if (key === current.saved) return Promise.resolve();
    current.saved = key;
    const project: Project = {
      version: 1,
      id: current.id,
      updatedAt: Date.now(),
      screen: content.screen,
      media: content.media.map(({ id, file, duration }) => ({ id, name: file.name, size: file.size, type: file.type, duration })),
      pieces: content.pieces,
      trim: content.trim,
      ...(content.output ? { output: content.output } : {}),
      ...(content.captions ? { captions: content.captions, captionStyle: content.captionStyle } : {}),
      ...(content.sounds ? { sounds: content.sounds, clipVolume: content.clipVolume, voice: content.voice } : {}),
    };
    const work = writes.then(async () => {
      current.lock ??= takeLock();
      if (!(await current.lock)) {
        current.lock = null; // try again with the next change
        current.saved = null;
        show(current, "Not backed up: a project is being edited in another tab.");
        return;
      }
      try {
        await store.save(project);
      } catch (error) {
        current.saved = null;
        logger.warn("Could not back up the cuts:", error);
        show(current, "Couldn't back up your cuts: this browser's storage is full or turned off.");
        return;
      }
      const media = project.media.map(({ id }) => id).join();
      if (media === current.storedMedia) return;
      current.storedMedia = media;
      void storeVideos(current, content.media);
    });
    writes = work;
    return work;
  }

  function show(owner: Session, message: string) {
    const { status } = owner.source;
    if (session === owner && status.textContent !== message) status.textContent = message;
  }

  /** Keeps a way back to each video: a link to it, or else a copy. */
  function storeVideos(owner: Session, media: ProjectContent["media"]) {
    const work = files.then(async () => {
      let copied = false;
      let failed = false;
      /** Videos there's no room for, in bytes. */
      let tooBig = 0;
      try {
        // Only now that this project is saved may the previous one's videos go
        await store.keepOnly(media.map(({ id }) => id));
      } catch (error) {
        logger.warn("Could not clear old backups:", error);
      }
      for (const [index, { id, file }] of media.entries()) {
        try {
          const stored = await store.getMedia(id);
          if (stored) {
            copied ||= "blob" in stored;
            continue;
          }
          const handle = await fileHandleFor(file);
          if (handle) {
            await store.putMedia(id, { handle });
            continue;
          }
          const free = await freeSpace();
          if (free !== null && file.size + SPARE_BYTES > free) {
            tooBig += file.size;
            continue;
          }
          const which = media.length > 1 ? `file ${index + 1} of ${media.length}` : "the video";
          show(owner, `Backing up ${which} (${formatBytes(file.size)})…`);
          await store.putMedia(id, { blob: file });
          copied = true;
        } catch (error) {
          logger.warn("Could not back up the video:", error);
          failed = true;
        }
      }
      if (copied) askToPersist();
      const videos = plural(media.map(({ file }) => file));
      show(owner, tooBig
        ? `Your cuts are backed up, but there isn't room to copy ${media.length === 1 ? "the video" : "every file"} (${formatBytes(tooBig)}). Keep the original to recover them.`
        : failed
          ? `Your cuts are backed up, but ${videos} couldn't be copied. Keep the original to recover them.`
          : copied
            ? `Your cuts and a copy of ${videos} are backed up on this device.`
            : "Your cuts are backed up on this device.");
    });
    files = work;
    return work;
  }

  /** Stops following the video (it is being closed or replaced). What was saved stays saved. */
  function close() {
    if (!session) return;
    const ending = session;
    void flush();
    session = null;
    ending.source.status.textContent = "";
    // Let the last write, and a copy it started, finish before another tab may take over
    void writes.then(() => files).then(async () => (await ending.lock)?.());
  }

  // --- The start screen's offer ---

  async function showCard() {
    wantCard = true;
    await writes;
    let project: Project | null = null;
    try {
      const saved = await store.load();
      project = saved && asTimeline(saved);
    } catch (error) {
      logger.warn("Could not check for saved work:", error);
    }
    if (!wantCard) return;
    offered = project;
    chosen = new Map();
    card.hidden = !project;
    if (project) describe(project);
  }

  function hideCard() {
    wantCard = false;
    card.hidden = true;
  }

  function describe(project: Project, note = "") {
    const count = project.pieces.length;
    const used = project.media.filter(isShown(project));
    const more = used.length - 1;
    text.replaceChildren(
      Object.assign(document.createElement("strong"), { textContent: "Continue editing " }),
      `“${used[0].name}”${more ? ` and ${more} more` : ""}: ${count} clip${count === 1 ? "" : "s"} on the timeline, saved ${ago(project.updatedAt)}.`,
      note ? ` ${note}` : "",
    );
    resumeButton.hidden = !!note;
    chooseButton.hidden = skipButton.hidden = !note;
    chooseButton.lastChild!.textContent = project.sounds?.length ? "Choose files" : more ? "Choose videos" : "Choose the video";
    chooser.accept = project.sounds?.length ? "video/*,audio/*" : "video/*";
  }

  /** Runs `task` if no other tab is saving. It returns true to keep the lock (and release it later itself). */
  async function alone(task: (release: () => void) => Promise<boolean>) {
    // A tab that just closed its project may still be letting go of the lock
    await writes;
    await files;
    const release = await takeLock();
    if (!release) {
      if (offered) describe(offered);
      text.append(" It's open in another tab. Close that tab first.");
      return;
    }
    let kept = false;
    try {
      kept = await task(release);
    } finally {
      if (!kept) release();
    }
  }

  let busy = false;
  async function run(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    const buttons = [resumeButton, chooseButton, skipButton, discardButton];
    buttons.forEach((button) => (button.disabled = true));
    try {
      await task();
    } catch (error) {
      logger.error("Saved project:", error);
      if (offered) describe(offered);
      text.append(" Something went wrong reading it. Try again.");
    } finally {
      buttons.forEach((button) => (button.disabled = false));
      busy = false;
    }
  }

  /** `added`: files the user just chose for missing videos. `skip`: go on without those still missing. */
  async function resume(project: Project, release: () => void, added: File[] = [], skip = false): Promise<boolean> {
    const used = project.media.filter(isPlayed(project));
    const found = new Map<string, File>();
    const missing: ProjectMedia[] = [];
    let wrong: File | null = null;
    for (const media of used) {
      let file = chosen.get(media.id) ?? null;
      if (!file) {
        const stored = await store.getMedia(media.id);
        if (stored && "handle" in stored) file = await openLinkedFile(stored.handle);
        else if (stored) file = new File([stored.blob], media.name, { type: media.type });
        if (file && !(await isSameVideo(file, media))) file = null;
      }
      if (file) found.set(media.id, file);
      else missing.push(media);
    }
    for (const file of added) {
      // The same name first, for clips of equal length
      const candidates = [...missing].sort((a, b) => Number(b.name === file.name) - Number(a.name === file.name));
      let match: ProjectMedia | null = null;
      for (const media of candidates) {
        if (await isSameVideo(file, media)) { match = media; break; }
      }
      if (!match) {
        wrong ??= file;
        continue;
      }
      missing.splice(missing.indexOf(match), 1);
      chosen.set(match.id, file);
      found.set(match.id, file);
    }
    // Added audio alone is nothing to go on with
    const hasClip = project.pieces.some((piece) => found.has(piece.media));
    if (missing.length && !(skip && hasClip)) {
      const names = `“${missing[0].name}”${missing.length > 1 ? ` and ${missing.length - 1} more` : ""}`;
      describe(project, wrong
        ? `“${wrong.name}” isn't the same ${project.sounds?.length ? "file" : "video"}. Choose ${names}.`
        : used.length === 1
          ? "The video can't be reached any more, so choose it again to restore your cuts."
          : `${names} can't be reached any more. Choose ${missing.length === 1 ? "it" : "them"} again, or go on without.`);
      skipButton.hidden = !hasClip;
      return false;
    }
    // A video chosen again gets a new id, so the link or copy that failed is replaced
    const ids = new Map([...found.keys()].map((id) => [id, chosen.has(id) ? newId() : id]));
    const pieces = project.pieces.filter((piece) => found.has(piece.media)).map((piece) => ({ ...piece, media: ids.get(piece.media)! }));
    const active = project.pieces.slice(0, project.trim.active).filter((piece) => found.has(piece.media)).length;
    const ready: Project = {
      ...project,
      media: used.filter(({ id }) => found.has(id)).map((media) => ({ ...media, id: ids.get(media.id)! })),
      pieces,
      ...(project.captions
        ? { captions: project.captions.filter(({ media }) => found.has(media)).map((entry) => ({ ...entry, media: ids.get(entry.media)! })) }
        : {}),
      ...(project.sounds
        ? { sounds: project.sounds.filter(({ media }) => found.has(media)).map((sound) => ({ ...sound, media: ids.get(sound.media)! })) }
        : {}),
      trim: { ...project.trim, active: Math.min(active, pieces.length - 1) },
    };
    const source = await opts.open(ready, new Map([...found].map(([id, file]) => [ids.get(id)!, file])));
    if (!source) return false;
    track(source, project.id);
    clearTimeout(timer);
    session!.lock = Promise.resolve(release);
    if (chosen.size || missing.length) {
      void flush();
    } else {
      const content = source.snapshot(newId, true);
      session!.saved = content && contentKey(content);
      show(session!, "Your saved cuts are restored. Changes are backed up on this device.");
    }
    return true;
  }

  resumeButton.addEventListener("click", () => {
    if (offered) void run(() => alone((release) => resume(offered!, release)));
  });
  chooseButton.addEventListener("click", () => chooser.click());
  chooser.addEventListener("change", () => {
    const added = Array.from(chooser.files ?? []);
    chooser.value = "";
    if (added.length && offered) void run(() => alone((release) => resume(offered!, release, added)));
  });
  skipButton.addEventListener("click", () => {
    if (offered) void run(() => alone((release) => resume(offered!, release, [], true)));
  });
  discardButton.addEventListener("click", () => {
    const project = offered;
    if (!project || busy) return;
    void run(async () => {
      const stored = await Promise.all(project.media.map(({ id }) => store.getMedia(id)));
      const one = project.media.length === 1;
      const copy = stored.some((media) => media && "blob" in media) ? ` and the backup copy of ${plural(project.media)}` : "";
      const names = `“${project.media[0].name}”${one ? "" : ` and ${project.media.length - 1} more`}`;
      if (!confirm(`Delete the saved cuts for ${names}${copy}? This can't be undone. Your original ${one ? "file isn't" : "files aren't"} touched.`)) return;
      await alone(async () => {
        await store.remove();
        await store.keepOnly([]);
        offered = null;
        hideCard();
        return false;
      });
    });
  });

  // The last chance to write before a tab is closed, or suspended by a phone
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
  window.addEventListener("pagehide", () => void flush());

  void showCard();

  return { track, changed, close, showCard, hideCard };
}

export type ProjectAutosave = ReturnType<typeof createProjectAutosave>;

// randomUUID needs a secure context, and the app also runs on plain-http local addresses
const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join("");

/** Resolves with a release function, or null when another tab holds the lock. */
function takeLock(): Promise<(() => void) | null> {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    navigator.locks
      .request(LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        return new Promise<void>((release) => resolve(release));
      })
      .catch(() => resolve(() => {}));
  });
}

async function estimateFreeSpace(): Promise<number | null> {
  const { quota, usage } = (await navigator.storage?.estimate?.()) ?? {};
  return quota === undefined ? null : quota - (usage ?? 0);
}

/** Asks the browser not to clear the copy when space runs low. Firefox would interrupt with a prompt, so not there. */
function askToPersist() {
  if (/firefox/i.test(navigator.userAgent)) return;
  void navigator.storage?.persist?.().catch(() => {});
}

/** Same size, or the same length: phones may re-encode a video each time it is chosen. */
async function isSameVideo(file: File, media: ProjectMedia) {
  if (file.size === media.size) return true;
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    return Math.abs((await input.computeDuration()) - media.duration) < 0.1;
  } catch {
    return false;
  } finally {
    input.dispose();
  }
}

function ago(time: number) {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return "just now";
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 60 * 24) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 60 / 24), "day");
}

// Optional output folder for every export (File System Access API, desktop
// Chrome / Edge). When set, downloads are written into the chosen folder (or
// one of its subfolders) instead of the browser's Downloads; when unset, or
// where the API is missing, files download as usual.
//
// The folder handle is kept in IndexedDB (the same store the file organizer
// uses for saved destinations) and the subfolder path in localStorage, so the
// choice survives reloads. After a reload the browser may ask once to allow
// access again; that's requested on the next save or by "Reconnect".

import { createOrganizerFolder, validateOrganizerName } from "./fileOrganizer";
import { createOrganizerDestinationStore, requestOrganizerDirectoryAccess } from "./organizerDestinations";
import { logger } from "./logger";

const RECORD_ID = "output-folder";
const PATH_KEY = "media-converter-output-path";

export type OutputFolderState = {
  directory: FileSystemDirectoryHandle | null;
  /** Subfolder names below the folder; [] saves at its top level. */
  path: string[];
  /** "granted" once the page may write there; anything else needs Reconnect (a click). */
  permission: PermissionState;
};

export type OutputSaveEvent =
  | { type: "saved"; names: string[]; where: string }
  | { type: "fallback"; names: string[]; error: string };

let store: ReturnType<typeof createOrganizerDestinationStore> | null = null;
let state: OutputFolderState = { directory: null, path: [], permission: "prompt" };
let loading: Promise<void> | null = null;
const changeListeners = new Set<(state: OutputFolderState) => void>();
const saveListeners = new Set<(event: OutputSaveEvent) => void>();

const picker = (window as Window & {
  showDirectoryPicker?: (options: { id: string; mode: "readwrite" }) => Promise<FileSystemDirectoryHandle>;
}).showDirectoryPicker;

/** Whether this browser can save into a chosen folder. */
export const outputFolderSupported = () => window.isSecureContext && typeof picker === "function";

const getStore = () => (store ??= createOrganizerDestinationStore("media-converter-output-folder"));

function emit() {
  const snapshot = getOutputFolder();
  changeListeners.forEach((listener) => listener(snapshot));
}

export const getOutputFolder = (): OutputFolderState => ({ ...state, path: [...state.path] });

/** Subscribes to folder, subfolder and permission changes. Returns an unsubscribe function. */
export function onOutputFolderChange(listener: (state: OutputFolderState) => void) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Subscribes to save results (for confirmations). Returns an unsubscribe function. */
export function onOutputSave(listener: (event: OutputSaveEvent) => void) {
  saveListeners.add(listener);
  return () => saveListeners.delete(listener);
}

async function queryPermission(directory: FileSystemDirectoryHandle): Promise<PermissionState> {
  const handle = directory as FileSystemDirectoryHandle & {
    queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  };
  try {
    return typeof handle.queryPermission === "function" ? await handle.queryPermission({ mode: "readwrite" }) : "granted";
  } catch {
    return "prompt";
  }
}

function readPath(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(PATH_KEY) ?? "[]");
    return Array.isArray(value) && value.every((name) => typeof name === "string") ? value : [];
  } catch {
    return [];
  }
}

function writePath(path: string[]) {
  try {
    if (path.length) localStorage.setItem(PATH_KEY, JSON.stringify(path));
    else localStorage.removeItem(PATH_KEY);
  } catch {
    // Storage unavailable: the subfolder lasts for this visit only
  }
}

/** Restores the saved folder (once per page). Never prompts. */
export function loadOutputFolder() {
  loading ??= (async () => {
    if (typeof indexedDB === "undefined") return;
    try {
      const saved = (await getStore().list()).find((record) => record.id === RECORD_ID);
      if (!saved) return;
      state = { directory: saved.directory, path: readPath(), permission: await queryPermission(saved.directory) };
      emit();
    } catch (error) {
      logger.warn("Could not restore the output folder:", error);
    }
  })();
  return loading;
}

/** Uses `directory` for every export from now on (null: back to browser downloads). */
export async function setOutputFolder(directory: FileSystemDirectoryHandle | null) {
  if (directory) {
    await getStore().put({ id: RECORD_ID, label: directory.name, directory });
    state = { directory, path: [], permission: await queryPermission(directory) };
  } else {
    await getStore().remove(RECORD_ID);
    state = { directory: null, path: [], permission: "prompt" };
  }
  writePath([]);
  emit();
}

/** Opens the folder picker (call from a click). Resolves false when the user cancels. */
export async function chooseOutputFolder() {
  if (!outputFolderSupported()) throw new Error("Choosing a folder needs desktop Chrome or Edge.");
  try {
    await setOutputFolder(await picker!.call(window, { id: "media-converter-output", mode: "readwrite" }));
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    throw error;
  }
}

/** Picks the subfolder exports go to ([] for the folder itself). */
export function setOutputPath(path: string[]) {
  state = { ...state, path: [...path] };
  writePath(path);
  emit();
}

/** Asks for write access again (call from a click). */
export async function reconnectOutputFolder() {
  if (!state.directory) return;
  try {
    await requestOrganizerDirectoryAccess(state.directory);
  } finally {
    state = { ...state, permission: await queryPermission(state.directory) };
    emit();
  }
}

async function resolveDirectory() {
  let directory = state.directory!;
  for (const name of state.path) {
    try {
      directory = await directory.getDirectoryHandle(name);
    } catch {
      throw new Error(`The subfolder "${state.path.join("/")}" no longer exists. Pick another one in the output folder menu.`);
    }
  }
  return directory;
}

/** Creates a folder inside the selected one and selects it. Returns its path. */
export async function createOutputSubfolder(name: string) {
  const trimmed = name.trim();
  validateOrganizerName(trimmed);
  await createOrganizerFolder(await resolveDirectory(), trimmed);
  setOutputPath([...state.path, trimmed]);
  return getOutputFolder().path;
}

/** "Project / renders" style label for the current target. */
export function describeOutputTarget(s: OutputFolderState = state) {
  return s.directory ? [s.directory.name, ...s.path].join(" / ") : "Downloads";
}

/** First free name: "clip.mp4", then "clip (2).mp4", … (never overwrites). */
async function freeName(directory: FileSystemDirectoryHandle, name: string) {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; n < 10_000; n++) {
    const candidate = n === 1 ? name : `${base} (${n})${ext}`;
    try {
      await directory.getFileHandle(candidate);
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotFoundError") return candidate;
      if (!(error instanceof DOMException && error.name === "TypeMismatchError")) throw error;
    }
  }
  throw new Error(`Too many files named like "${name}".`);
}

async function ensureAccess() {
  if (state.permission === "granted") return;
  await reconnectOutputFolder();
  if (getOutputFolder().permission !== "granted") throw new Error(`Access to "${state.directory!.name}" wasn't allowed.`);
}

async function writeFiles(files: { blob: Blob | Promise<Blob>; name: string }[]) {
  await ensureAccess();
  const directory = await resolveDirectory();
  const names: string[] = [];
  for (const file of files) {
    const name = await freeName(directory, file.name.replace(/[/\\\0]/g, "_") || "download");
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    try {
      await writable.write(await file.blob);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    names.push(name);
  }
  return names;
}

/** A plain browser download. */
export function browserDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Saves files into the output folder when one is set, otherwise downloads
 * them. If the folder can't be written, they download instead (and listeners
 * hear why). Start it from the click when possible: reconnecting needs one.
 */
export async function saveFiles(files: { blob: Blob | Promise<Blob>; name: string }[]): Promise<"folder" | "browser"> {
  if (!files.length) return "browser";
  if (state.directory) {
    try {
      const names = await writeFiles(files);
      const where = describeOutputTarget();
      logger.log(`Saved ${names.join(", ")} to ${where}.`);
      saveListeners.forEach((listener) => listener({ type: "saved", names, where }));
      return "folder";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn("Saving to the output folder failed; downloading instead:", error);
      saveListeners.forEach((listener) => listener({ type: "fallback", names: files.map((f) => f.name), error: message }));
    }
  }
  for (const file of files) {
    // Ready blobs download right away, inside the click that asked for them.
    browserDownload(file.blob instanceof Blob ? file.blob : await file.blob, file.name);
  }
  return "browser";
}

/** Saves one file: into the output folder when set, otherwise as a download. */
export const saveFile = (blob: Blob | Promise<Blob>, name: string) => saveFiles([{ blob, name }]);

/** True while exports go to a folder (callers may skip ZIPs then). */
export const hasOutputFolder = () => state.directory !== null;

/**
 * Routes clicks on the toolkit's own download links (`a[download]` with a
 * blob: or data: URL) into the output folder while one is set.
 */
export function bindOutputFolderDownloads(root: Document | ShadowRoot) {
  root.addEventListener(
    "click",
    (event) => {
      if (!state.directory) return;
      const link = (event.target as Element | null)?.closest?.("a[download]") as HTMLAnchorElement | null;
      if (!link || !/^(blob|data):/.test(link.href)) return;
      event.preventDefault();
      void saveFile(
        fetch(link.href).then((res) => res.blob()),
        link.download || "download",
      );
    },
    true,
  );
}

// Keeps the latest project on this device (IndexedDB): the project itself, and
// for each media file either a link to the original (desktop Chrome / Edge) or a
// copy of it. Nothing leaves the browser.
import { readProject, type Project } from "./project";

export type StoredMedia = { handle: FileSystemFileHandle } | { blob: Blob };

const PROJECT = "project";
const MEDIA = "media";
const CURRENT = "current";

export function createProjectStore(databaseName = "media-converter-project") {
  function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(PROJECT);
        request.result.createObjectStore(MEDIA);
      };
      request.onerror = () => reject(request.error ?? new Error("Browser storage could not be opened."));
      request.onsuccess = () => resolve(request.result);
    });
  }

  async function query<T>(name: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(name, mode);
        const request = action(transaction.objectStore(name));
        const fail = () => reject(transaction.error ?? request.error ?? new Error("Browser storage failed."));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = fail;
        transaction.onerror = fail;
      });
    } finally {
      database.close();
    }
  }

  return {
    async load(): Promise<Project | null> {
      return readProject(await query(PROJECT, "readonly", (store) => store.get(CURRENT)));
    },
    async save(project: Project) {
      await query(PROJECT, "readwrite", (store) => store.put(project, CURRENT));
    },
    async remove() {
      await query(PROJECT, "readwrite", (store) => store.delete(CURRENT));
    },
    async getMedia(id: string): Promise<StoredMedia | null> {
      return (await query(MEDIA, "readonly", (store) => store.get(id))) ?? null;
    },
    async putMedia(id: string, media: StoredMedia) {
      await query(MEDIA, "readwrite", (store) => store.put(media, id));
    },
    /** Deletes every stored file except the ones named, freeing their space. */
    async keepOnly(ids: string[]) {
      for (const key of await query(MEDIA, "readonly", (store) => store.getAllKeys())) {
        if (!ids.includes(String(key))) await query(MEDIA, "readwrite", (store) => store.delete(key));
      }
    },
  };
}

export type ProjectStore = ReturnType<typeof createProjectStore>;

// --- Links to original files (desktop Chrome / Edge) ---

const handles = new WeakMap<File, Promise<FileSystemFileHandle | null>>();

/** Notes where an opened file came from, so a project can link to it instead of copying it. */
export function rememberFileHandle(file: File, handle: FileSystemFileHandle | Promise<FileSystemFileHandle | null>) {
  handles.set(file, Promise.resolve(handle).catch(() => null));
}

export const fileHandleFor = (file: File) => handles.get(file) ?? Promise.resolve(null);

/** The files of a drop, noting where they came from (Chrome / Edge). Call during the drop event. */
export function takeDroppedFiles(data: DataTransfer): File[] {
  const files = Array.from(data.files);
  const items = Array.from(data.items).filter((item) => item.kind === "file");
  if (items.length === files.length) {
    items.forEach((item, index) => {
      const handle = (item as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> })
        .getAsFileSystemHandle?.();
      if (handle) rememberFileHandle(files[index], handle.then((h) => (h?.kind === "file" ? (h as FileSystemFileHandle) : null)));
    });
  }
  return files;
}

type OpenFilePicker = (options: {
  multiple: boolean;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle[]>;

/**
 * Picks files with a link back to them (desktop Chrome / Edge). Null when the
 * user cancels; throws where only the normal file chooser works. Phones get
 * that one too, since it offers the photo library.
 */
export async function pickLinkedFiles(accept: Record<string, string[]>, description: string): Promise<File[] | null> {
  const pick = (window as Window & { showOpenFilePicker?: OpenFilePicker }).showOpenFilePicker;
  if (!pick || !matchMedia("(pointer: fine)").matches) throw new Error("No linked file chooser");
  try {
    const picked = await pick({ multiple: true, types: [{ description, accept }] });
    return await Promise.all(picked.map(async (handle) => {
      const file = await handle.getFile();
      rememberFileHandle(file, handle);
      return file;
    }));
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError") return null;
    throw error;
  }
}

type PermissionHandle = FileSystemFileHandle & {
  queryPermission?(descriptor: { mode: "read" }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: "read" }): Promise<PermissionState>;
};

/** Reads a linked file, asking for access when needed (call from a click). Null when it's refused, moved or deleted. */
export async function openLinkedFile(handle: PermissionHandle): Promise<File | null> {
  try {
    let permission = (await handle.queryPermission?.({ mode: "read" })) ?? "granted";
    if (permission !== "granted") permission = (await handle.requestPermission?.({ mode: "read" })) ?? "denied";
    if (permission !== "granted") return null;
    const file = await handle.getFile();
    rememberFileHandle(file, handle);
    return file;
  } catch {
    return null;
  }
}

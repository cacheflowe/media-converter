// Remembers the folder (and subfolder) last opened in the folder workspace,
// so the start screen can offer "continue in …". The handle lives in
// IndexedDB (no file contents); access is asked for again on the next visit.
import { logger } from "./logger";
import { createOrganizerDestinationStore } from "./organizerDestinations";

const RECORD_ID = "folder";
const PATH_KEY = "media-converter-folder-path";

export type RememberedFolder = { directory: FileSystemDirectoryHandle; path: string[] };

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?(descriptor: { mode: "read" }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: "read" }): Promise<PermissionState>;
};

export function createFolderMemory(databaseName = "media-converter-folder") {
  const store = createOrganizerDestinationStore(databaseName);

  function readPath(): string[] {
    try {
      const path = JSON.parse(localStorage.getItem(PATH_KEY) ?? "[]");
      return Array.isArray(path) ? path.filter((name) => typeof name === "string") : [];
    } catch {
      return [];
    }
  }

  return {
    async load(): Promise<RememberedFolder | null> {
      try {
        const record = (await store.list()).find((item) => item.id === RECORD_ID);
        return record ? { directory: record.directory, path: readPath() } : null;
      } catch (error) {
        logger.warn("Could not load the remembered folder:", error);
        return null;
      }
    },
    /** Remembers the folder shown: `stack` runs from the chosen folder down to the open subfolder. */
    async save(stack: FileSystemDirectoryHandle[]) {
      if (!stack.length) return;
      localStorage.setItem(PATH_KEY, JSON.stringify(stack.slice(1).map((folder) => folder.name)));
      try {
        await store.put({ id: RECORD_ID, label: stack[0].name, directory: stack[0] });
      } catch (error) {
        logger.warn("Could not remember the folder:", error);
      }
    },
    /** Asks for read access again (needs a click on later visits). */
    async requestAccess(directory: FileSystemDirectoryHandle) {
      const handle = directory as PermissionHandle;
      let permission = (await handle.queryPermission?.({ mode: "read" })) ?? "granted";
      if (permission !== "granted") permission = (await handle.requestPermission?.({ mode: "read" })) ?? "denied";
      return permission === "granted";
    },
  };
}

export type FolderMemory = ReturnType<typeof createFolderMemory>;

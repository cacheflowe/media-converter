import type { OrganizerDirectory } from "./fileOrganizer";

export interface SavedOrganizerDestination {
  id: string;
  label: string;
  directory: OrganizerDirectory;
}

export interface OrganizerDestinationStore {
  list(): Promise<SavedOrganizerDestination[]>;
  put(destination: SavedOrganizerDestination): Promise<void>;
  remove(id: string): Promise<void>;
}

function isDestination(value: unknown): value is SavedOrganizerDestination {
  return typeof value === "object" && value !== null
    && "id" in value && typeof value.id === "string" && !!value.id
    && "label" in value && typeof value.label === "string" && !!value.label.trim()
    && "directory" in value && value.directory instanceof FileSystemDirectoryHandle;
}

export function createOrganizerDestinationStore(
  databaseName = "media-converter-organizer-destinations",
): OrganizerDestinationStore {
  const storeName = "destinations";
  function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: "id" });
      request.onerror = () => reject(request.error ?? new Error("Cannot open saved destination storage."));
      request.onblocked = () => {
        blocked = true;
        reject(new Error("Saved destination storage is blocked. Close other app tabs and retry."));
      };
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else resolve(request.result);
      };
    });
  }

  async function query<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = action(transaction.objectStore(storeName));
        let result: T;
        request.onsuccess = () => { result = request.result; };
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error("Saved destination storage failed."));
        transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error("Saved destination storage failed."));
      });
    } finally {
      database.close();
    }
  }

  return {
    async list() {
      const records: unknown[] = await query("readonly", store => store.getAll());
      if (!records.every(isDestination)) throw new Error("Saved destination data is invalid.");
      return records.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    },
    async put(destination) {
      if (!isDestination(destination)) throw new Error("Cannot save an invalid destination folder.");
      await query("readwrite", store => store.put(destination));
    },
    async remove(id) {
      if (!id) throw new Error("A saved destination ID is required.");
      await query("readwrite", store => store.delete(id));
    },
  };
}

interface PermissionDirectory extends OrganizerDirectory {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
}

/** Call from a user gesture, never while loading saved handles from storage. */
export async function requestOrganizerDirectoryAccess(directory: OrganizerDirectory) {
  const handle = directory as PermissionDirectory;
  if (typeof handle.queryPermission !== "function" || typeof handle.requestPermission !== "function") {
    throw new Error("This browser cannot reconnect saved folders. Use desktop Chrome or Edge.");
  }
  const options = { mode: "readwrite" } as const;
  if (await handle.queryPermission(options) === "granted") return;
  if (await handle.requestPermission(options) !== "granted") {
    throw new Error(`Read/write access to "${directory.name}" was not granted. Grant access when prompted or choose the folder again.`);
  }
}

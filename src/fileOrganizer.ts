export type OrganizerDirectory = FileSystemDirectoryHandle;

export type OrganizerMediaKind = "image" | "video" | "audio" | "file";
export type OrganizerMoveStage = "copying" | "verifying" | "deleting";

export function organizerMediaKind(name: string, type = ""): OrganizerMediaKind {
  const extension = name.toLowerCase().split(".").pop() ?? "";
  if (type.startsWith("image/") || /^(jpe?g|png|gif|webp|avif|heic|heif|bmp|svg)$/.test(extension)) return "image";
  if (type.startsWith("video/") || /^(mp4|mov|webm|mkv|avi|m4v)$/.test(extension)) return "video";
  if (type.startsWith("audio/") || /^(mp3|wav|m4a|flac|ogg|opus|aac|weba|aiff?)$/.test(extension)) return "audio";
  return "file";
}

export function validateOrganizerName(name: string) {
  if (!name.trim() || name === "." || name === ".." || /[/\\\0]/.test(name)) {
    throw new Error("Enter a filename or folder name, not a path.");
  }
}

export async function readOrganizerDirectory(directory: OrganizerDirectory, signal: AbortSignal) {
  const files: FileSystemFileHandle[] = [];
  const folders: OrganizerDirectory[] = [];
  for await (const entry of directory.values()) {
    signal.throwIfAborted();
    if (entry.kind === "directory") folders.push(entry);
    else files.push(entry);
  }
  signal.throwIfAborted();
  const byName = (a: FileSystemHandle, b: FileSystemHandle) => a.name.localeCompare(b.name, undefined, { numeric: true });
  return { files: files.sort(byName), folders: folders.sort(byName) };
}

function isNamedError(error: unknown, name: string) {
  return error instanceof Error && error.name === name;
}

/** True when a file or folder called `name` exists in `directory`. */
async function isNameTaken(directory: OrganizerDirectory, name: string) {
  try {
    await directory.getFileHandle(name);
  } catch (error) {
    if (isNamedError(error, "NotFoundError")) return false;
    if (!isNamedError(error, "TypeMismatchError")) throw error;
  }
  return true;
}

async function requireUnusedName(directory: OrganizerDirectory, name: string) {
  if (await isNameTaken(directory, name)) {
    throw new Error(`"${name}" already exists in this destination. Choose another name or folder; nothing was overwritten.`);
  }
}

const ID_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";

/** `photo.jpg` → `photo-k3f9x.jpg`: a short random id before the extension. */
export function withShortId(name: string) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => ID_CHARS[n % ID_CHARS.length]).join("");
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)}-${id}${name.slice(dot)}` : `${name}-${id}`;
}

/** `name` if it's free in `directory`, otherwise `name` with a short random id that is. */
async function unusedName(directory: OrganizerDirectory, name: string) {
  if (!(await isNameTaken(directory, name))) return name;
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = withShortId(name);
    if (!(await isNameTaken(directory, candidate))) return candidate;
  }
  throw new Error(`Couldn't find a free name for "${name}" in this destination; nothing was overwritten.`);
}

export type OrganizerTransferOptions = {
  /** When the name is taken, save under the name plus a short random id instead of refusing. */
  renameOnCollision?: boolean;
};

export async function createOrganizerFolder(directory: OrganizerDirectory, name: string) {
  validateOrganizerName(name);
  await requireUnusedName(directory, name);
  return directory.getDirectoryHandle(name, { create: true });
}

async function verifyBytes(source: File, destination: File, signal: AbortSignal, progress: (fraction: number) => void) {
  if (destination.size !== source.size) throw new Error("Destination size does not match the source.");
  const chunkSize = 1024 * 1024;
  for (let offset = 0; offset < source.size; offset += chunkSize) {
    signal.throwIfAborted();
    const [a, b] = await Promise.all([
      source.slice(offset, offset + chunkSize).arrayBuffer(),
      destination.slice(offset, offset + chunkSize).arrayBuffer(),
    ]);
    const left = new Uint8Array(a);
    const right = new Uint8Array(b);
    if (left.length !== right.length) throw new Error("Destination contents do not match the source.");
    for (let index = 0; index < left.length; index++) {
      if (left[index] !== right[index]) throw new Error("Destination contents do not match the source.");
    }
    progress(Math.min(1, (offset + chunkSize) / source.size));
  }
  signal.throwIfAborted();
}

/** External files have no portable atomic move or exclusive-create API. Never
 * overwrite a known entry, and do not delete either copy on an ambiguous failure. */
export async function moveOrganizerFile(
  sourceDirectory: OrganizerDirectory,
  sourceHandle: FileSystemFileHandle,
  destinationDirectory: OrganizerDirectory,
  name: string,
  signal: AbortSignal,
  onProgress: (stage: OrganizerMoveStage, fraction: number) => void = () => {},
  options: OrganizerTransferOptions = {},
) {
  return transferOrganizerFile(sourceDirectory, sourceHandle, destinationDirectory, name, signal, onProgress, true, options);
}

export async function copyOrganizerFile(
  sourceDirectory: OrganizerDirectory,
  sourceHandle: FileSystemFileHandle,
  destinationDirectory: OrganizerDirectory,
  name: string,
  signal: AbortSignal,
  onProgress: (stage: OrganizerMoveStage, fraction: number) => void = () => {},
  options: OrganizerTransferOptions = {},
) {
  return transferOrganizerFile(sourceDirectory, sourceHandle, destinationDirectory, name, signal, onProgress, false, options);
}

/** Removes a copied file from the destination only if its size and timestamp match the original copy. */
export async function undoCopiedOrganizerFile(
  destinationDirectory: OrganizerDirectory,
  name: string,
  expectedSize: number,
  expectedLastModified: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  validateOrganizerName(name);
  const handle = await destinationDirectory.getFileHandle(name);
  const file = await handle.getFile();
  signal.throwIfAborted();
  if (file.size !== expectedSize || file.lastModified !== expectedLastModified) {
    throw new Error(`"${name}" changed since it was copied. Remove it manually if you want to discard it.`);
  }
  await destinationDirectory.removeEntry(name);
}

async function transferOrganizerFile(
  sourceDirectory: OrganizerDirectory,
  sourceHandle: FileSystemFileHandle,
  destinationDirectory: OrganizerDirectory,
  name: string,
  signal: AbortSignal,
  onProgress: (stage: OrganizerMoveStage, fraction: number) => void,
  removeSource: boolean,
  options: OrganizerTransferOptions,
) {
  const requestedName = name;
  let destinationCreated = false;
  let removingSource = false;
  try {
    signal.throwIfAborted();
    validateOrganizerName(name);
    if (await sourceDirectory.isSameEntry(destinationDirectory)) {
      throw new Error("Choose a destination different from the source folder.");
    }
    if (options.renameOnCollision) name = await unusedName(destinationDirectory, name);
    else await requireUnusedName(destinationDirectory, name);
    const source = await sourceHandle.getFile();
    signal.throwIfAborted();
    const destinationHandle = await destinationDirectory.getFileHandle(name, { create: true });
    destinationCreated = true;
    if ((await destinationHandle.getFile()).size !== 0) {
      throw new Error(`The destination changed while preparing the ${removeSource ? "move" : "copy"}.`);
    }
    signal.throwIfAborted();
    const writable = await destinationHandle.createWritable();
    let copied = 0;
    onProgress("copying", 0);
    await source.stream().pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        signal.throwIfAborted();
        copied += chunk.byteLength;
        controller.enqueue(chunk);
        onProgress("copying", source.size ? copied / source.size : 1);
      },
    })).pipeTo(writable, { signal });

    onProgress("verifying", 0);
    const destination = await destinationHandle.getFile();
    await verifyBytes(source, destination, signal, fraction => onProgress("verifying", fraction));
    const currentSourceHandle = await sourceDirectory.getFileHandle(sourceHandle.name);
    const currentDestinationHandle = await destinationDirectory.getFileHandle(name);
    const currentSource = await currentSourceHandle.getFile();
    const currentDestination = await currentDestinationHandle.getFile();
    if (
      !(await sourceHandle.isSameEntry(currentSourceHandle)) ||
      !(await destinationHandle.isSameEntry(currentDestinationHandle)) ||
      currentSource.size !== source.size || currentSource.lastModified !== source.lastModified ||
      currentDestination.size !== destination.size || currentDestination.lastModified !== destination.lastModified
    ) {
      throw new Error(`A file changed during the ${removeSource ? "move" : "copy"}. Check both folders before retrying.`);
    }
    signal.throwIfAborted();
    const renamed = name !== requestedName;
    if (!removeSource) return { name, renamed, size: source.size, lastModified: currentDestination.lastModified };
    onProgress("deleting", 1);
    signal.throwIfAborted();
    removingSource = true;
    await sourceDirectory.removeEntry(sourceHandle.name);
    return { name, renamed, size: source.size, lastModified: currentDestination.lastModified };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const message = removingSource
      ? `Verified copy saved as "${name}", but source removal failed: ${detail} Check both folders.`
      : `${signal.aborted ? `${removeSource ? "Move" : "Copy"} canceled.` : detail} The source was not deleted by this app.${
          destinationCreated ? ` A copy or empty file may remain at "${name}"; check it before retrying.` : ""
        }`;
    if (signal.aborted && !removingSource) throw new DOMException(message, "AbortError");
    throw new Error(message, { cause: error });
  }
}

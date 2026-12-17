// Folder browser: open a local folder from the start screen, browse its
// subfolders in a tree and its media in a thumbnail grid, then open one file
// in its editor (with Back / Previous / Next above it) or several as a batch.
// The folder and subfolder are remembered between visits. Read-only: this
// never changes the folder. Needs the File System Access API (desktop Chrome/Edge).
import { organizerMediaKind } from "./fileOrganizer";
import { logger } from "./logger";
import { createOrganizerDestinationStore } from "./organizerDestinations";
import type { ToolkitRoot } from "./toolkitCore";
import { createFolderTree, type FolderTree } from "./uiFolderTree";
import { createMediaGrid, type MediaGridItem, type MediaGridKind } from "./uiMediaGrid";

type BrowseItem = MediaGridItem & { handle: FileSystemFileHandle };
type Filter = "all" | MediaGridKind;

const RECORD_ID = "browse-folder";
const PATH_KEY = "media-converter-browse-path";
const FILTER_KEY = "media-converter-browse-filter";

type DirectoryPicker = (options: { id: string; mode: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?(descriptor: { mode: "read" }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: "read" }): Promise<PermissionState>;
};

export function createFolderBrowserWorkflow(opts: {
  root: ToolkitRoot;
  /** Shows the browse workspace (switches workspace mode and reveals it). */
  show: () => void;
  /** Opens files as if they were dropped; resolves once loaded. */
  openFiles: (files: File[]) => Promise<void> | void;
  /** False while something (a conversion, a file move) must not be interrupted. */
  canOpen: () => boolean;
}) {
  const get = <T extends HTMLElement>(id: string) => opts.root.getElementById(`browse-${id}`) as T;
  const entry = get<HTMLElement>("entry");
  const openButton = get<HTMLButtonElement>("open");
  const continueButton = get<HTMLButtonElement>("continue");
  const changeButton = get<HTMLButtonElement>("change");
  const treeHost = get<HTMLElement>("tree");
  const pathLabel = get<HTMLElement>("path");
  const summary = get<HTMLElement>("summary");
  const openSelected = get<HTMLButtonElement>("open-selected");
  const clearButton = get<HTMLButtonElement>("clear");
  const gridHost = get<HTMLElement>("grid");
  const bar = get<HTMLElement>("bar");
  const backButton = get<HTMLButtonElement>("back");
  const backLabel = get<HTMLElement>("back-label");
  const position = get<HTMLElement>("position");
  const prevButton = get<HTMLButtonElement>("prev");
  const nextButton = get<HTMLButtonElement>("next");
  const filterInputs = [...opts.root.querySelectorAll<HTMLInputElement>('input[name="browse-filter"]')];

  const picker = (globalThis as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  const supported = typeof picker === "function";
  const store = createOrganizerDestinationStore("media-converter-browse-folder");

  let rootDir: FileSystemDirectoryHandle | null = null;
  let tree: FolderTree<FileSystemDirectoryHandle> | null = null;
  let path: string[] = [];
  let folderItems: BrowseItem[] = [];
  let shown: BrowseItem[] = [];
  let listVersion = 0;
  /** The file(s) opened from here, for the bar above the editor. */
  let context: { list: BrowseItem[]; index: number } | { list: BrowseItem[]; index: -1 } | null = null;
  let opening = false;

  const grid = createMediaGrid<BrowseItem>({
    label: "Media files",
    onOpen: (item) => void open([item], shown),
    onSelectionChange: (items) => syncSelection(items.length),
  });
  gridHost.append(grid.element);

  const readFilter = (): Filter => (filterInputs.find((input) => input.checked)?.value as Filter) ?? "all";
  const stored = localStorage.getItem(FILTER_KEY);
  filterInputs.forEach((input) => (input.checked = input.value === (stored ?? "all")));

  function syncSelection(count: number) {
    openSelected.disabled = count === 0;
    clearButton.disabled = count === 0;
    openSelected.textContent = count > 1 ? `Open ${count} selected` : "Open selected";
    const kinds = new Set(grid.getSelected().map((item) => item.kind));
    const total = shown.length;
    summary.textContent = !rootDir
      ? ""
      : !total
        ? folderItems.length
          ? "No files of this type here. Pick another filter or folder."
          : "No images, video or audio in this folder. Pick a subfolder on the left."
        : `${total} file${total === 1 ? "" : "s"}${count ? ` · ${count} selected` : ""}${
            kinds.size > 1 ? " · mixed types: only the largest group of one type opens as a batch" : ""
          }`;
  }

  function describe() {
    return [rootDir?.name ?? "", ...path].filter(Boolean).join(" / ");
  }

  function applyFilter() {
    const filter = readFilter();
    shown = folderItems.filter((item) => filter === "all" || item.kind === filter);
    grid.setItems(shown);
  }

  async function listFolder(directory: FileSystemDirectoryHandle) {
    const version = ++listVersion;
    summary.textContent = "Reading folder…";
    const items: BrowseItem[] = [];
    try {
      for await (const handle of (directory as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
        if (handle.kind !== "file" || handle.name.startsWith(".")) continue;
        const kind = organizerMediaKind(handle.name);
        if (kind === "file") continue;
        const file = handle as FileSystemFileHandle;
        items.push({ name: file.name, kind, handle: file, getFile: () => file.getFile() });
      }
    } catch (error) {
      logger.warn("Could not read the folder:", error);
      if (version === listVersion) summary.textContent = "This folder can't be read. It may have been moved or deleted.";
      return;
    }
    if (version !== listVersion) return;
    items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    folderItems = items;
    pathLabel.textContent = describe();
    applyFilter();
  }

  function buildTree() {
    if (!rootDir) return;
    tree = createFolderTree({
      root: rootDir,
      label: "Folders",
      selected: path,
      onSelect: (next, directories) => {
        path = next;
        localStorage.setItem(PATH_KEY, JSON.stringify(path));
        syncEntry();
        void listFolder(directories[directories.length - 1]);
      },
      onError: (error) => logger.warn("Could not read a subfolder:", error),
    });
    treeHost.replaceChildren(tree.element);
    // The tree falls back to the deepest folder that still exists (and reports it via onSelect)
    void tree.ready.then(() => {
      const selected = tree!.getSelectedDirectories();
      if (tree!.getSelected().length === path.length) void listFolder(selected[selected.length - 1]);
    });
  }

  async function useFolder(directory: FileSystemDirectoryHandle, keepPath: boolean) {
    rootDir = directory;
    if (!keepPath) {
      path = [];
      localStorage.setItem(PATH_KEY, "[]");
    }
    folderItems = [];
    shown = [];
    grid.dispose();
    buildTree();
    syncEntry();
    opts.show();
    try {
      await store.put({ id: RECORD_ID, label: directory.name, directory });
    } catch (error) {
      logger.warn("Could not remember the folder:", error);
    }
  }

  function syncEntry() {
    entry.hidden = !supported;
    openButton.title = "Browse a folder's images, video and audio";
    continueButton.hidden = !supported || !rootDir;
    continueButton.textContent = rootDir ? `or continue in 📂 ${describe()}` : "";
    continueButton.title = rootDir ? `Browse ${describe()} again` : "";
  }

  async function pickFolder() {
    if (!picker) return;
    try {
      const directory = await picker({ id: "media-converter-browse", mode: "read" });
      await useFolder(directory, false);
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") logger.error("Could not open the folder:", error);
    }
  }

  async function reopen() {
    if (!rootDir) return pickFolder();
    const handle = rootDir as PermissionHandle;
    let permission = (await handle.queryPermission?.({ mode: "read" })) ?? "granted";
    if (permission !== "granted") permission = (await handle.requestPermission?.({ mode: "read" })) ?? "denied";
    if (permission !== "granted") {
      logger.warn("Folder access was not granted.");
      return;
    }
    if (tree) {
      opts.show();
    } else {
      await useFolder(rootDir, true);
    }
  }

  async function open(items: BrowseItem[], list: BrowseItem[]) {
    if (opening || !items.length || !opts.canOpen()) return;
    opening = true;
    try {
      const files = await Promise.all(items.map((item) => item.getFile()));
      context = items.length === 1 ? { list, index: list.indexOf(items[0]) } : { list: items, index: -1 };
      await opts.openFiles(files);
    } catch (error) {
      logger.error("Could not read the file:", error);
      context = null;
    } finally {
      opening = false;
      syncBar();
    }
  }

  function syncBar() {
    bar.hidden = !context;
    if (!context) return;
    backLabel.textContent = `Back to ${path.length ? path[path.length - 1] : rootDir?.name ?? "folder"}`;
    const single = context.index >= 0;
    prevButton.hidden = nextButton.hidden = !single;
    prevButton.disabled = !single || context.index <= 0;
    nextButton.disabled = !single || context.index >= context.list.length - 1;
    position.textContent = single
      ? `${context.index + 1} of ${context.list.length} · ${context.list[context.index].name}`
      : `${context.list.length} files from ${describe()}`;
  }

  function step(delta: number) {
    if (!context || context.index < 0) return;
    const item = context.list[context.index + delta];
    if (item) void open([item], context.list);
  }

  openButton.addEventListener("click", () => void pickFolder());
  continueButton.addEventListener("click", () => void reopen());
  changeButton.addEventListener("click", () => void pickFolder());
  filterInputs.forEach((input) =>
    input.addEventListener("change", () => {
      localStorage.setItem(FILTER_KEY, readFilter());
      applyFilter();
    }),
  );
  openSelected.addEventListener("click", () => void open(grid.getSelected(), shown));
  clearButton.addEventListener("click", () => grid.clearSelection());
  backButton.addEventListener("click", () => {
    if (!opts.canOpen()) return;
    context = null;
    syncBar();
    opts.show();
  });
  prevButton.addEventListener("click", () => step(-1));
  nextButton.addEventListener("click", () => step(1));

  // Restore the remembered folder (access is asked for again on the first click)
  syncEntry();
  if (supported) {
    try {
      path = JSON.parse(localStorage.getItem(PATH_KEY) ?? "[]");
      if (!Array.isArray(path)) path = [];
    } catch {
      path = [];
    }
    void store
      .list()
      .then((records) => {
        const record = records.find((item) => item.id === RECORD_ID);
        if (record && !rootDir) {
          rootDir = record.directory;
          syncEntry();
        }
      })
      .catch((error) => logger.warn("Could not load the remembered folder:", error));
  }

  return {
    /** Browses a folder handed over another way (e.g. dropped on the start screen). */
    openFolder(directory: FileSystemDirectoryHandle) {
      if (!opts.canOpen()) return;
      void useFolder(directory, false);
    },
    /** True while a file opened from here is on screen (the core should keep the bar). */
    isOpening: () => opening,
    /** Forget the opened-file context (another file was opened, or the user went home). */
    clearContext() {
      if (opening) return;
      context = null;
      syncBar();
    },
    /** Hide the bar while the browse workspace itself (or another tool) is showing. */
    setActive(active: boolean) {
      if (active) {
        context = null;
        syncBar();
      }
    },
  };
}

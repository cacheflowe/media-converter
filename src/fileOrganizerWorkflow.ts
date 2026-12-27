import { logger } from "./logger";
import {
  copyOrganizerFile, createOrganizerFolder, moveOrganizerFile, organizerMediaKind, readOrganizerDirectory,
  undoCopiedOrganizerFile, type OrganizerDirectory,
} from "./fileOrganizer";
import { formatBytes, imagePreviewUrl, isHeicFile } from "./shared";
import { createVideoThumbnail } from "./videoThumbnail";
import {
  createOrganizerDestinationStore, requestOrganizerDirectoryAccess,
  type OrganizerDestinationStore, type SavedOrganizerDestination,
} from "./organizerDestinations";
import type { ToolkitRoot } from "./toolkitCore";
import { uiButton, uiIcon } from "./uiKit";
import { createFolderTree, type FolderTree } from "./uiFolderTree";

type DirectorySide = "source" | "destination";
interface OrganizerServices {
  /** `readOnly` asks for read access only (browsing, copying); otherwise it follows the Move / Copy setting. */
  pickDirectory: ((side: DirectorySide, readOnly?: boolean) => Promise<OrganizerDirectory>) | null;
  destinationStore?: OrganizerDestinationStore;
}

type DirectoryPicker = (options: { id: string; mode: "read" | "readwrite" }) => Promise<OrganizerDirectory>;
/** The browser's folder picker, looked up when used. */
const picker = () => (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;

/** What the rest of the app hears from the folder workspace. */
export interface OrganizerEvents {
  /** The previewed file or the selection changed. */
  onSelectionChange?: (current: FileSystemFileHandle | null, selection: FileSystemFileHandle[]) => void;
  /** A file was double-clicked (open it). */
  onOpenFile?: (file: FileSystemFileHandle) => void;
  /** The source folder being shown changed (root first). */
  onSourceChange?: (stack: OrganizerDirectory[]) => void;
  /** The open destination folder changed. */
  onDestinationChange?: () => void;
}

export function createFileOrganizerWorkflow(
  { root, ...events }: { root: ToolkitRoot } & OrganizerEvents,
  services: OrganizerServices = {
    pickDirectory: window.isSecureContext && picker()
      ? (side, readOnly) => picker()!.call(window, {
        id: `media-organizer-${side}`,
        mode: side === "source" && (readOnly || (root.getElementById("organizer-transfer-copy") as HTMLInputElement).checked) ? "read" : "readwrite",
      })
      : null,
  },
) {
  const get = <T extends HTMLElement>(id: string) => {
    const element = root.getElementById(`organizer-${id}`);
    if (!element) throw new Error(`Missing organizer control #organizer-${id}.`);
    return element as T;
  };
  const workspace = get<HTMLElement>("workspace");
  const settingsFields = get<HTMLFieldSetElement>("settings-fields");
  const transferFields = get<HTMLFieldSetElement>("transfer-fields");
  const panel = get<HTMLElement>("source-panel");
  const panelTitle = get<HTMLElement>("panel-title");
  const panelToggle = get<HTMLButtonElement>("panel-toggle");
  const sourceFields = get<HTMLFieldSetElement>("source-fields");
  const destinationFields = get<HTMLFieldSetElement>("destination-fields");
  const previewFields = get<HTMLFieldSetElement>("preview-fields");
  const sourcePath = get<HTMLElement>("source-path");
  const destinationPath = get<HTMLElement>("destination-path");
  const sourceTreeHost = get<HTMLElement>("source-tree");
  const destinationHint = get<HTMLElement>("destination-hint");
  const fileList = get<HTMLElement>("files");
  const summary = get<HTMLElement>("summary");
  const filter = get<HTMLSelectElement>("filter");
  const modeStandard = get<HTMLInputElement>("mode-standard");
  const modeAudio = get<HTMLInputElement>("mode-audio");
  const autoplay = get<HTMLInputElement>("autoplay");
  const autoplayLabel = get<HTMLElement>("autoplay-label");
  const audioGuide = get<HTMLElement>("audio-guide");
  const videoHint = get<HTMLElement>("video-hint");
  const transferMove = get<HTMLInputElement>("transfer-move");
  const transferCopy = get<HTMLInputElement>("transfer-copy");
  const consentLabel = get<HTMLElement>("consent-label");
  const safety = get<HTMLElement>("safety");
  const thumbnailSize = get<HTMLSelectElement>("thumbnail-size");
  const multiple = get<HTMLInputElement>("multiple");
  const selectAll = get<HTMLButtonElement>("select-all");
  const clearSelection = get<HTMLButtonElement>("clear-selection");
  const search = get<HTMLInputElement>("search");
  const filename = get<HTMLInputElement>("filename");
  const consent = get<HTMLInputElement>("consent");
  const destinationTreeHost = get<HTMLElement>("destination-tree");
  const destinationButton = get<HTMLButtonElement>("destination");
  const sourceButton = get<HTMLButtonElement>("source");
  const savedTitle = get<HTMLElement>("saved-title");
  const refresh = get<HTMLButtonElement>("refresh");
  const transferResultBox = get<HTMLElement>("transfer-result");
  const previous = get<HTMLButtonElement>("previous");
  const restart = get<HTMLButtonElement>("restart");
  const next = get<HTMLButtonElement>("next");
  const image = get<HTMLImageElement>("image");
  const video = get<HTMLVideoElement>("video");
  const audio = get<HTMLAudioElement>("audio");
  const previewName = get<HTMLElement>("preview-name");
  const previewInfo = get<HTMLElement>("preview-info");
  const playbackStatus = get<HTMLElement>("playback-status");
  const previewFallback = get<HTMLElement>("preview-fallback");
  const status = get<HTMLElement>("status");
  const progress = get<HTMLProgressElement>("progress");
  const undoBtn = get<HTMLButtonElement>("undo");
  const cancel = get<HTMLButtonElement>("cancel");
  const history = get<HTMLOListElement>("history");
  const savedList = get<HTMLElement>("saved-list");
  const savedStatus = get<HTMLElement>("saved-status");
  const addSaved = get<HTMLButtonElement>("saved-add");
  const saveCurrent = get<HTMLButtonElement>("saved-current");
  const savedRetry = get<HTMLButtonElement>("saved-retry");
  const destinationStore = services.destinationStore ?? createOrganizerDestinationStore();
  const destinationHintText = destinationHint.textContent ?? "";
  /** "New folder", kept last among the open destination folder's subfolders in the tree. */
  const newFolderRow = document.createElement("li");
  const newFolderLine = document.createElement("div");
  newFolderLine.className = "ui-tree-row";
  const newFolderButton = document.createElement("button");
  newFolderButton.type = "button";
  newFolderButton.id = "organizer-new-folder";
  newFolderButton.className = "ui-tree-name";
  newFolderButton.innerHTML = `${uiIcon("plus")}<span>New folder</span>`;
  const projectName = document.createElement("input");
  projectName.type = "text";
  projectName.id = "organizer-project-name";
  projectName.placeholder = "Folder name";
  projectName.autocomplete = "off";
  projectName.setAttribute("aria-label", "New folder name");
  const createProject = document.createElement("button");
  createProject.type = "button";
  createProject.id = "organizer-create-project";
  createProject.className = "ui-tree-row-button";
  createProject.innerHTML = uiIcon("check");
  createProject.setAttribute("aria-label", "Create folder");
  createProject.title = "Create folder";
  const cancelNewFolder = document.createElement("button");
  cancelNewFolder.type = "button";
  cancelNewFolder.className = "ui-tree-row-button";
  cancelNewFolder.innerHTML = uiIcon("close");
  cancelNewFolder.setAttribute("aria-label", "Cancel new folder");
  cancelNewFolder.title = "Cancel";
  newFolderLine.append(newFolderButton, projectName, createProject, cancelNewFolder);
  newFolderRow.append(newFolderLine);
  let naming = false;
  let savedDestinations: SavedOrganizerDestination[] = [];
  let savedLoading = false;
  let savedError: string | null = null;
  let savedLoadVersion = 0;
  let sourceStack: OrganizerDirectory[] = [];
  /** Explorer trees of the source and destination folders; picking a folder in one browses there. */
  const trees: Record<DirectorySide, { root: OrganizerDirectory; tree: FolderTree } | null> = { source: null, destination: null };
  let sourceReadOnly = false;
  let destinationStack: OrganizerDirectory[] = [];
  let sourceEntries: Awaited<ReturnType<typeof readOrganizerDirectory>> = { files: [], folders: [] };
  let destinationEntries: OrganizerDirectory[] = [];
  let visibleFiles: FileSystemFileHandle[] = [];
  let visibleDestinations: OrganizerDirectory[] = [];
  let selected: FileSystemFileHandle | null = null;
  const selection = new Set<FileSystemFileHandle>();
  let selectionAnchor: FileSystemFileHandle | null = null;
  interface UndoItem {
    sourceDir: OrganizerDirectory;
    sourceName: string;
    destDir: OrganizerDirectory;
    destName: string;
    size: number;
    lastModified: number;
  }
  interface UndoEntry {
    mode: "move" | "copy";
    destLabel: string;
    items: UndoItem[];
  }
  const undoStack: UndoEntry[] = [];
  let operation: AbortController | null = null;
  let moving = false;
  let active = false;
  /** The folder panel is showing in another workspace: keep its thumbnails, but no previews or shortcuts. */
  let docked = false;
  const panelShown = () => active || docked;
  /** Badges on files by name ("Editing", "In batch", "Saved") while they're open elsewhere or new. */
  let marks = new Map<string, string>();
  const tileHandles = new Map<HTMLButtonElement, FileSystemFileHandle>();
  let previewVersion = 0;
  let previewUrl: string | null = null;
  const thumbnailUrls: string[] = [];
  let thumbnailAbort: AbortController | null = null;
  let listVersion = 0;
  let standardFilter = "media";
  const hoverVideo = document.createElement("video");
  hoverVideo.className = "organizer-hover-video";
  hoverVideo.muted = true;
  hoverVideo.loop = true;
  hoverVideo.playsInline = true;
  hoverVideo.preload = "auto";
  hoverVideo.hidden = true;
  hoverVideo.tabIndex = -1;
  hoverVideo.setAttribute("aria-hidden", "true");
  let hoverOwner: HTMLButtonElement | null = null;
  let hoverAbort: AbortController | null = null;
  let hoverUrl: string | null = null;
  let hoverTimer: number | undefined;

  const source = () => sourceStack.at(-1);
  const destination = () => destinationStack.at(-1);
  const isAudioMode = () => modeAudio.checked;
  const isCopyMode = () => transferCopy.checked;
  const canTransfer = () => isCopyMode() || consent.checked;

  function message(text: string, error = false) {
    status.textContent = text;
    status.classList.toggle("organizer-error", error);
  }

  /** The last copy/move's outcome, under the destination tree where the transfer started. */
  function transferResult(text: string | null, tone: "success" | "warn" | "danger" = "success") {
    transferResultBox.hidden = !text;
    transferResultBox.textContent = text ?? "";
    transferResultBox.className = `ui-callout ui-callout--${tone}`;
  }

  function sync() {
    const busy = !!operation;
    const audioMode = isAudioMode();
    const copyMode = isCopyMode();
    settingsFields.disabled = transferFields.disabled = busy;
    sourceFields.disabled = destinationFields.disabled = busy || !services.pickDirectory;
    previewFields.disabled = busy || !selected;
    sourceTreeHost.inert = busy;
    sourceTreeHost.hidden = !trees.source;
    sourcePath.hidden = !!trees.source;
    sourceButton.textContent = source() ? "📂 Change source folder" : "📂 Choose source folder";
    sourceButton.classList.toggle("outline", !!source());
    destinationTreeHost.inert = busy;
    destinationTreeHost.hidden = !trees.destination;
    destinationPath.hidden = !!trees.destination;
    search.hidden = !trees.destination;
    destinationButton.textContent = destination() ? "📂 Change destination folder" : "📂 Choose destination folder";
    destinationButton.classList.toggle("outline", !!destination());
    refresh.disabled = busy || !source();
    filter.disabled = busy || !source() || audioMode;
    thumbnailSize.disabled = busy || audioMode;
    search.disabled = busy || !destination();
    newFolderButton.disabled = projectName.disabled = createProject.disabled = busy || !destination();
    newFolderButton.hidden = naming;
    projectName.hidden = createProject.hidden = cancelNewFolder.hidden = !naming;
    multiple.disabled = busy || !source();
    selectAll.disabled = busy || !visibleFiles.length;
    clearSelection.disabled = busy || !selection.size;
    filename.disabled = busy || selection.size !== 1;
    previous.disabled = next.disabled = busy || visibleFiles.length < 2;
    restart.disabled = busy || (!!audio.hidden && !!video.hidden);
    syncSendButtons();
    savedList.querySelectorAll<HTMLButtonElement>("button").forEach(button => {
      button.disabled = busy || savedLoading || (button.hasAttribute("data-move") && (!selection.size || !canTransfer()));
    });
    addSaved.disabled = busy || savedLoading || !!savedError;
    saveCurrent.disabled = busy || savedLoading || !!savedError || !destination();
    savedRetry.disabled = busy || savedLoading;
    undoBtn.disabled = busy || !undoStack.length;
    const nextUndo = undoStack.at(-1);
    undoBtn.title = nextUndo
      ? `Undo ${nextUndo.mode} of ${nextUndo.items.length === 1 ? `"${nextUndo.items[0].sourceName}"` : `${nextUndo.items.length} files`}`
      : "Nothing to undo";
    cancel.hidden = !busy;
    progress.hidden = !busy;
    workspace.setAttribute("aria-busy", String(busy));
    workspace.dataset.transfer = copyMode ? "copy" : "move";
    autoplayLabel.hidden = !audioMode;
    audioGuide.hidden = !audioMode;
    videoHint.hidden = audioMode;
    fileList.dataset.mode = audioMode ? "audio" : "standard";
    consentLabel.hidden = copyMode;
    safety.classList.toggle("ui-callout--danger", !copyMode);
    safety.classList.toggle("ui-callout--success", copyMode);
    safety.textContent = copyMode
      ? "Copies are verified byte for byte; the original stays in the source folder. Nothing is overwritten: a file whose name is taken gets a short id added (photo-k3f9x.jpg). Canceled or failed copies may leave a destination file."
      : "Each move copies and verifies every byte before permanently deleting the source, without the Recycle Bin. Nothing is overwritten: a file whose name is taken gets a short id added (photo-k3f9x.jpg). Keep this tab open and avoid editing either folder during a move. Canceled or failed moves may leave a destination copy.";
    sourcePath.dataset.empty = String(!sourceStack.length);
    destinationPath.dataset.empty = String(!destinationStack.length);
    sourcePath.textContent = sourceStack.map(folder => folder.name).join(" / ") || "No source folder selected";
    destinationPath.textContent = destinationStack.map(folder => folder.name).join(" / ") || "No destination folder selected";
    summary.textContent = source()
      ? `${visibleFiles.length} of ${sourceEntries.files.length} files in this folder · ${selection.size} selected`
      : "Choose the folder you want to sort.";
    panelTitle.textContent = sourceStack.map(folder => folder.name).join(" / ") || "Files";
    panelTitle.title = panelTitle.textContent;
    events.onSelectionChange?.(selected, visibleFiles.filter(file => selection.has(file)));
  }

  function clearPreview() {
    previewVersion++;
    video.pause();
    audio.pause();
    for (const media of [video, audio]) {
      media.removeAttribute("src");
      media.load();
      media.hidden = true;
    }
    image.removeAttribute("src");
    image.hidden = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    playbackStatus.textContent = "";
    previewFallback.hidden = false;
  }

  function clearThumbnails() {
    stopHoverPreview();
    listVersion++;
    thumbnailAbort?.abort();
    thumbnailAbort = null;
    thumbnailUrls.forEach(url => URL.revokeObjectURL(url));
    thumbnailUrls.length = 0;
  }

  function stopHoverPreview() {
    if (!hoverAbort && !hoverUrl) return;
    hoverAbort?.abort();
    hoverAbort = null;
    hoverOwner = null;
    window.clearTimeout(hoverTimer);
    hoverTimer = undefined;
    hoverVideo.pause();
    hoverVideo.removeAttribute("src");
    hoverVideo.load();
    hoverVideo.hidden = true;
    hoverVideo.remove();
    if (hoverUrl) URL.revokeObjectURL(hoverUrl);
    hoverUrl = null;
  }

  async function showHoverPreview(handle: FileSystemFileHandle, choose: HTMLButtonElement) {
    if (!active || operation || hoverOwner === choose) return;
    stopHoverPreview();
    const controller = new AbortController();
    hoverAbort = controller;
    hoverOwner = choose;
    const version = listVersion;
    choose.querySelector(".organizer-hover-status")?.remove();
    const current = () => !controller.signal.aborted && active && version === listVersion && hoverOwner === choose;
    function fail(error: unknown) {
      if (!current()) return;
      logger.warn(`Organizer hover preview unavailable for "${handle.name}":`, error);
      stopHoverPreview();
      const notice = document.createElement("span");
      notice.className = "organizer-hover-status";
      notice.textContent = "No hover preview";
      notice.title = error instanceof Error ? error.message : String(error);
      notice.setAttribute("role", "status");
      choose.append(notice);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopHoverPreview();
    }, { signal: controller.signal });
    window.addEventListener("blur", stopHoverPreview, { signal: controller.signal });
    hoverTimer = window.setTimeout(() => {
      fail(new Error("Video hover preview did not start. This browser may block automatic playback."));
    }, 8000);
    try {
      const file = await handle.getFile();
      if (!current()) return;
      hoverUrl = URL.createObjectURL(file);
      hoverVideo.addEventListener("playing", () => {
        if (!current()) return;
        window.clearTimeout(hoverTimer);
        hoverTimer = undefined;
        hoverVideo.hidden = false;
      }, { once: true, signal: controller.signal });
      hoverVideo.addEventListener("loadeddata", () => {
        if (!current()) return;
        hoverVideo.hidden = false;
        void hoverVideo.play().catch(fail);
      }, { once: true, signal: controller.signal });
      hoverVideo.addEventListener("error", () => {
        if (hoverVideo.error && hoverVideo.getAttribute("src")) {
          fail(new Error(hoverVideo.error.message || "This browser cannot play this video."));
        }
      }, { once: true, signal: controller.signal });
      hoverVideo.src = hoverUrl;
      choose.append(hoverVideo);
    } catch (error) {
      fail(error);
    }
  }

  async function showPreview(handle: FileSystemFileHandle) {
    const version = previewVersion;
    try {
      const file = await handle.getFile();
      if (version !== previewVersion || !active) return;
      previewInfo.textContent = `${formatBytes(file.size)} - ${file.type || "File"}`;
      const kind = organizerMediaKind(file.name, file.type);
      if (kind === "file") {
        previewFallback.textContent = "No preview for this file type. You can still transfer it.";
        return;
      }
      const element = kind === "image" ? image : kind === "video" ? video : audio;
      if (kind === "audio") audio.preload = isAudioMode() && autoplay.checked ? "auto" : "metadata";
      if (kind === "image" && isHeicFile(file)) {
        // Only Safari's <img> shows HEIC: decode it to a screen-sized JPEG
        const url = await imagePreviewUrl(file, 2048);
        if (version !== previewVersion || !active) {
          URL.revokeObjectURL(url);
          return;
        }
        previewUrl = url;
      } else {
        previewUrl = URL.createObjectURL(file);
      }
      element.src = previewUrl;
      element.hidden = false;
      previewFallback.hidden = true;
      sync();
      if (kind === "audio" && isAudioMode() && autoplay.checked && !document.hidden) {
        void audio.play().catch(error => {
          if (version !== previewVersion || !active || document.hidden || !autoplay.checked || !isAudioMode()) return;
          logger.warn("Audio sample auto-play failed:", error);
          playbackStatus.textContent = "Auto-play was blocked or failed. Use the audio player to preview this file.";
        });
      } else if (kind === "audio" && isAudioMode() && autoplay.checked && document.hidden) {
        playbackStatus.textContent = "Auto-play is paused while this tab is hidden. Use the audio player to preview this file.";
      }
    } catch (error) {
      if (version === previewVersion && active) {
        logger.error("Organizer preview failed:", error);
        previewFallback.textContent = `Cannot read this file: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
  }

  function selectFile(handle: FileSystemFileHandle | null, preserveSelection = false) {
    if (!preserveSelection) {
      selection.clear();
      if (handle) selection.add(handle);
      selectionAnchor = handle;
    }
    clearPreview();
    selected = handle;
    filename.value = handle?.name ?? "";
    previewName.textContent = handle?.name ?? "Select a file";
    previewInfo.textContent = "";
    previewFallback.textContent = source() && !visibleFiles.length
      ? "No matching files here. Browse a subfolder or change the file filter."
      : "Choose a file on the left to preview it.";
    fileList.querySelectorAll<HTMLButtonElement>("button").forEach((button, index) => {
      button.setAttribute("aria-pressed", String(selection.has(visibleFiles[index])));
      button.classList.toggle("organizer-file-preview", visibleFiles[index] === handle);
    });
    if (handle && active) void showPreview(handle);
    sync();
  }

  function chooseFile(handle: FileSystemFileHandle, event: MouseEvent) {
    if (event.shiftKey && selectionAnchor && visibleFiles.includes(selectionAnchor)) {
      const start = visibleFiles.indexOf(selectionAnchor);
      const end = visibleFiles.indexOf(handle);
      if (!event.ctrlKey && !event.metaKey && !multiple.checked) selection.clear();
      visibleFiles.slice(Math.min(start, end), Math.max(start, end) + 1).forEach(file => selection.add(file));
    } else if (multiple.checked || event.ctrlKey || event.metaKey) {
      if (selection.has(handle)) selection.delete(handle);
      else selection.add(handle);
      selectionAnchor = handle;
    } else {
      selection.clear();
      selection.add(handle);
      selectionAnchor = handle;
    }
    selectFile(handle, true);
  }

  function renderFiles(preferred = selected) {
    clearThumbnails();
    const version = listVersion;
    const controller = new AbortController();
    thumbnailAbort = controller;
    const jobs: (() => Promise<void>)[] = [];
    let running = 0;
    function drain() {
      while (running < 2 && !controller.signal.aborted) {
        const job = jobs.shift();
        if (!job) break;
        running++;
        void job().finally(() => { running--; drain(); });
      }
    }
    visibleFiles = sourceEntries.files.filter(file => {
      const kind = organizerMediaKind(file.name);
      return filter.value === "all" || (filter.value === "media" ? kind !== "file" : kind === filter.value);
    });
    tileHandles.clear();
    fileList.replaceChildren(...visibleFiles.map(handle => {
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "organizer-file secondary outline";
      tileHandles.set(choose, handle);
      const mark = marks.get(handle.name);
      if (mark) choose.dataset.mark = mark;
      choose.addEventListener("click", event => chooseFile(handle, event));
      choose.addEventListener("dblclick", () => {
        if (!operation) events.onOpenFile?.(handle);
      });
      const badge = document.createElement("span");
      const kind = organizerMediaKind(handle.name);
      badge.className = "organizer-file-badge";
      badge.textContent = kind === "file" ? "FILE" : kind.toUpperCase();
      const name = document.createElement("span");
      name.textContent = handle.name;
      choose.append(badge, name);
      if (kind === "video") {
        choose.addEventListener("pointerenter", event => {
          if (event.pointerType === "mouse" || event.pointerType === "pen") void showHoverPreview(handle, choose);
        });
        choose.addEventListener("pointerleave", () => {
          if (hoverOwner === choose && !choose.matches(":focus-visible")) stopHoverPreview();
        });
        choose.addEventListener("focus", () => {
          if (choose.matches(":focus-visible")) void showHoverPreview(handle, choose);
        });
        choose.addEventListener("blur", () => { if (hoverOwner === choose) stopHoverPreview(); });
      }
      if (kind === "image" || kind === "video") {
        const thumbnail = document.createElement("img");
        thumbnail.alt = "";
        thumbnail.hidden = true;
        const observer = new IntersectionObserver(entries => {
          if (controller.signal.aborted || !entries.some(entry => entry.isIntersecting)) return;
          observer.disconnect();
          jobs.push(async () => {
            try {
              const file = await handle.getFile();
              if (version !== listVersion || !panelShown()) return;
              if (kind === "video") {
                const src = await createVideoThumbnail(file, controller.signal);
                if (version !== listVersion || !panelShown()) return;
                thumbnail.src = src;
              } else {
                // HEIC is decoded to a small JPEG; other images load as they are
                const url = await imagePreviewUrl(file, 480);
                thumbnailUrls.push(url);
                if (version !== listVersion || !panelShown()) return;
                thumbnail.src = url;
              }
            } catch (error) {
              if (version === listVersion && panelShown()) {
                logger.warn(`Organizer thumbnail unavailable for "${handle.name}":`, error);
                badge.textContent = `${kind.toUpperCase()} - No preview`;
                badge.title = error instanceof Error ? error.message : String(error);
              }
            }
          });
          drain();
        });
        thumbnail.addEventListener("load", () => {
          thumbnail.hidden = false;
          badge.hidden = kind !== "video";
          badge.classList.toggle("organizer-video-label", kind === "video");
        });
        thumbnail.addEventListener("error", () => { thumbnail.hidden = true; });
        choose.prepend(thumbnail);
        observer.observe(choose);
        thumbnailObservers.push(observer);
      }
      return choose;
    }));
    for (const handle of selection) {
      if (!visibleFiles.includes(handle)) selection.delete(handle);
    }
    const preview = preferred && visibleFiles.includes(preferred) ? preferred : visibleFiles[0] ?? null;
    selectFile(preview, selection.size > 0);
  }

  const thumbnailObservers: IntersectionObserver[] = [];

  function renderSource(preferred?: FileSystemFileHandle | null) {
    thumbnailObservers.forEach(observer => observer.disconnect());
    thumbnailObservers.length = 0;
    renderFiles(preferred);
  }

  /** A send arrow for the end of a folder row (destination tree and saved folders). */
  function sendButton(folder: OrganizerDirectory, label: string, saved: boolean, reconnect = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ui-tree-action";
    button.dataset.move = "";
    button.dataset.name = label;
    if (saved) button.dataset.saved = "";
    button.innerHTML = uiIcon("arrow-right");
    button.disabled = !!operation || !selection.size || !canTransfer();
    button.addEventListener("click", () => void moveTo(folder, reconnect));
    labelSendButton(button);
    return button;
  }

  function labelSendButton(button: HTMLButtonElement) {
    const verb = isCopyMode() ? "Copy" : "Move";
    const name = button.dataset.name ?? "";
    button.setAttribute("aria-label", `${verb} to ${button.dataset.saved !== undefined ? "saved " : ""}${name}`);
    button.title = `${verb} the selected files to ${name}${button.dataset.key ? ` (press ${button.dataset.key})` : ""}`;
  }

  /** Enables the tree's send arrows when there is something to send, and words them for Move / Copy. */
  function syncSendButtons() {
    destinationTreeHost.querySelectorAll<HTMLButtonElement>("[data-move]").forEach(button => {
      button.disabled = !!operation || !selection.size || !canTransfer();
    });
    for (const host of [destinationTreeHost, savedList]) {
      host.querySelectorAll<HTMLButtonElement>("[data-move]").forEach(labelSendButton);
    }
  }

  /** Filters the open folder's subfolders in the tree and numbers the first nine for the 1-9 keys. */
  function decorateDestinations() {
    const tree = trees.destination?.tree;
    if (!tree) return;
    const query = search.value.toLowerCase();
    tree.element.querySelectorAll<HTMLElement>(".ui-tree-key").forEach(key => key.remove());
    tree.element.querySelectorAll<HTMLElement>("[data-key]").forEach(button => delete button.dataset.key);
    tree.element.querySelectorAll<HTMLElement>("[role=treeitem][hidden]").forEach(item => { item.hidden = false; });
    const children = tree.children(pathOf("destination"));
    for (const child of children) child.item.hidden = !child.name.toLowerCase().includes(query);
    visibleDestinations.slice(0, 9).forEach((folder, index) => {
      const action = children.find(child => child.name === folder.name)?.row.querySelector<HTMLButtonElement>(":scope > [data-move]");
      if (!action) return;
      const key = document.createElement("kbd");
      key.className = "ui-kbd ui-tree-key";
      key.textContent = String(index + 1);
      key.setAttribute("aria-hidden", "true");
      action.dataset.key = key.textContent;
      action.before(key);
      labelSendButton(action);
    });
  }

  function renderDestinations() {
    const query = search.value.toLowerCase();
    visibleDestinations = destinationEntries.filter(folder => folder.name.toLowerCase().includes(query));
    decorateDestinations();
    destinationHint.textContent = !destination() ? "Choose your projects folder to send files into it."
      : query && !visibleDestinations.length ? "No matching folders here."
      : destinationHintText;
    sync();
  }

  function setNaming(value: boolean) {
    naming = value;
    if (!value) projectName.value = "";
    sync();
    if (value) projectName.focus();
    else if (newFolderRow.isConnected) newFolderButton.focus({ preventScroll: true });
  }

  function renderSavedDestinations() {
    savedStatus.textContent = savedLoading ? "Loading saved destinations..."
      : savedError ? `Saved folders unavailable: ${savedError} Folder browsing still works.`
      : savedDestinations.length ? "Saved on this browser. Open or transfer to a folder to reconnect if prompted."
      : "No saved destinations yet. Add any folder, or save the current destination.";
    savedStatus.classList.toggle("organizer-error", !!savedError);
    savedRetry.hidden = !savedError;
    savedTitle.textContent = savedDestinations.length ? `Saved folders (${savedDestinations.length})` : "Saved folders";
    savedList.replaceChildren(...savedDestinations.map(entry => {
      const item = document.createElement("li");
      const row = document.createElement("div");
      row.className = "ui-tree-row";
      row.innerHTML = `<span class="ui-tree-icon" aria-hidden="true">📁</span>`;
      const open = uiButton(entry.label, () => {
        void run(async signal => {
          await requestOrganizerDirectoryAccess(entry.directory);
          signal.throwIfAborted();
          await readFolder("destination", [entry.directory], signal);
        });
      }, "ui-tree-name");
      open.title = `Browse ${entry.label}`;
      open.setAttribute("aria-label", `Open saved destination ${entry.label}`);
      const remove = uiButton("", () => {
        void run(async signal => {
          signal.throwIfAborted();
          cancel.disabled = true;
          await destinationStore.remove(entry.id);
          savedLoadVersion++;
          savedDestinations = savedDestinations.filter(item => item.id !== entry.id);
          renderSavedDestinations();
          message(`Removed "${entry.label}" from saved destinations. The folder and its files were not deleted.`);
        }).then(() => { if (active) addSaved.focus({ preventScroll: true }); });
      }, "ui-tree-row-button");
      remove.innerHTML = uiIcon("close");
      remove.title = "Remove this bookmark (the folder stays)";
      remove.setAttribute("aria-label", `Remove saved destination ${entry.label}`);
      row.append(open, remove, sendButton(entry.directory, entry.label, true, true));
      item.append(row);
      return item;
    }));
    sync();
  }

  async function loadSavedDestinations() {
    const version = ++savedLoadVersion;
    savedLoading = true;
    savedError = null;
    renderSavedDestinations();
    try {
      const entries = await destinationStore.list();
      if (version === savedLoadVersion) savedDestinations = entries;
    } catch (error) {
      if (version === savedLoadVersion) {
        logger.error("Loading saved destinations failed:", error);
        savedError = error instanceof Error ? error.message : String(error);
      }
    } finally {
      if (version === savedLoadVersion) {
        savedLoading = false;
        renderSavedDestinations();
      }
    }
  }

  async function saveDestination(directory: OrganizerDirectory, label: string, signal: AbortSignal) {
    const entries = await destinationStore.list();
    let existing: SavedOrganizerDestination | undefined;
    for (const entry of entries) {
      signal.throwIfAborted();
      if (await entry.directory.isSameEntry(directory)) { existing = entry; break; }
    }
    signal.throwIfAborted();
    cancel.disabled = true;
    const entry = { id: existing?.id ?? crypto.randomUUID(), label: label || "Destination folder", directory };
    await destinationStore.put(entry);
    savedLoadVersion++;
    savedDestinations = [...entries.filter(item => item.id !== entry.id), entry]
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    renderSavedDestinations();
    message(`Saved "${entry.label}" for future visits.`);
  }

  async function run(action: (signal: AbortSignal) => Promise<void>, isMove = false, reportBelow = false) {
    if (operation) return;
    stopHoverPreview();
    const controller = new AbortController();
    operation = controller;
    moving = isMove;
    cancel.disabled = false;
    progress.removeAttribute("value");
    sync();
    try {
      await action(controller.signal);
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      if (!aborted) logger.error("File organizer failed:", error);
      const text = aborted && !isMove ? "Folder selection or reading canceled. Previous selections are unchanged."
        : error instanceof Error ? error.message : String(error);
      message(text, !aborted);
      if (reportBelow) transferResult(text, aborted ? "warn" : "danger");
    } finally {
      operation = null;
      moving = false;
      sync();
    }
  }

  async function readFolder(side: DirectorySide, stack: OrganizerDirectory[], signal: AbortSignal) {
    const entries = await readOrganizerDirectory(stack[stack.length - 1], signal);
    if (side === "source") {
      selection.clear();
      selectionAnchor = null;
      sourceStack = stack;
      sourceEntries = entries;
      syncTree("source");
      renderSource(null);
      events.onSourceChange?.(stack);
    } else {
      destinationStack = stack;
      destinationEntries = entries.folders;
      search.value = "";
      syncTree("destination");
      renderDestinations();
      events.onDestinationChange?.();
    }
    message(`Choose a file, then click a folder's arrow to ${isCopyMode() ? "copy" : "move"} it there.`);
  }

  const stackOf = (side: DirectorySide) => side === "source" ? sourceStack : destinationStack;
  const pathOf = (side: DirectorySide) => stackOf(side).slice(1).map(folder => folder.name);

  /** Builds the tree for a new root, or moves its selection to the folder being shown. */
  function syncTree(side: DirectorySide) {
    const root = stackOf(side)[0];
    const current = trees[side];
    if (current?.root === root) {
      void current.tree.reveal(pathOf(side));
      return;
    }
    const tree = createFolderTree({
      root,
      label: side === "source" ? "Source folders" : "Destination folders",
      selected: pathOf(side),
      onSelect: (_path, directories) => void browse(side, directories),
      onError: error => logger.warn(`Could not read a ${side} subfolder:`, error),
      ...side === "destination" && {
        rowAction: (_path: string[], directories: OrganizerDirectory[]) => {
          const folder = directories[directories.length - 1];
          return sendButton(folder, folder.name, false);
        },
        trailer: newFolderRow,
        // Subfolders load lazily (also after a browse finished): number and enable their arrows
        onLoad: () => { decorateDestinations(); syncSendButtons(); },
      },
    });
    trees[side] = { root, tree };
    (side === "source" ? sourceTreeHost : destinationTreeHost).replaceChildren(tree.element);
  }

  async function browse(side: DirectorySide, stack: OrganizerDirectory[]) {
    await run(async signal => {
      message("Reading folder...");
      await readFolder(side, stack, signal);
    });
  }

  async function pickFolder(side: DirectorySide, forceReadOnly = false) {
    const pickDirectory = services.pickDirectory;
    if (!pickDirectory) return;
    await run(async signal => {
      const readOnly = side === "source" && (forceReadOnly || isCopyMode());
      const directory = await pickDirectory(side, forceReadOnly || undefined);
      signal.throwIfAborted();
      await readFolder(side, [directory], signal);
      if (side === "source") sourceReadOnly = readOnly;
    });
  }

  async function moveTo(folder: OrganizerDirectory, reconnect = false) {
    const handles = visibleFiles.filter(handle => selection.has(handle));
    const parent = source();
    if (operation || !handles.length || !parent || !canTransfer()) return;
    const copying = isCopyMode();
    const name = handles.length === 1 ? filename.value : null;
    const index = selected ? visibleFiles.indexOf(selected) : 0;
    const focused = root.activeElement;
    const scrollPositions: { element: HTMLElement; top: number; left: number }[] = [];
    let ancestor: HTMLElement | null = fileList;
    while (ancestor) {
      scrollPositions.push({ element: ancestor, top: ancestor.scrollTop, left: ancestor.scrollLeft });
      ancestor = ancestor.parentElement ?? (ancestor.getRootNode() instanceof ShadowRoot
        ? (ancestor.getRootNode() as ShadowRoot).host as HTMLElement : null);
    }
    const pageX = window.scrollX;
    const pageY = window.scrollY;
    const restoreScroll = () => {
      scrollPositions.forEach(({ element, top, left }) => { element.scrollTop = top; element.scrollLeft = left; });
      window.scrollTo({ left: pageX, top: pageY, behavior: "instant" });
    };
    let completed = 0;
    let lastCopiedIndex = index;
    const transferred: UndoItem[] = [];
    const renamed: string[] = [];
    video.pause();
    audio.pause();
    transferResult(null);
    try {
      await run(async signal => {
        if (!copying && sourceReadOnly) await requestOrganizerDirectoryAccess(parent);
        signal.throwIfAborted();
        if (reconnect) await requestOrganizerDirectoryAccess(folder);
        for (const handle of handles) {
          try {
            signal.throwIfAborted();
            cancel.disabled = false;
            const transfer = copying ? copyOrganizerFile : moveOrganizerFile;
            const result = await transfer(parent, handle, folder, name ?? handle.name, signal, (stage, fraction) => {
              const fileProgress = stage === "copying" ? fraction / 2 : stage === "verifying" ? 0.5 + fraction / 2 : 1;
              progress.value = (completed + fileProgress) / handles.length;
              cancel.disabled = stage === "deleting";
              message(`${completed + 1} of ${handles.length}: ${stage === "deleting" ? "Verified. Removing" : stage === "copying" ? "Copying" : "Verifying"} ${handle.name} - ${Math.round(fraction * 100)}%`);
            }, { renameOnCollision: true });
            if (result.renamed) renamed.push(`"${name ?? handle.name}" saved as "${result.name}"`);
            transferred.push({
              sourceDir: parent,
              sourceName: handle.name,
              destDir: folder,
              destName: result.name,
              size: result.size,
              lastModified: result.lastModified,
            });
            if (copying) {
              lastCopiedIndex = visibleFiles.indexOf(handle);
            } else {
              const tile = fileList.children[visibleFiles.indexOf(handle)];
              tile?.remove();
              sourceEntries.files = sourceEntries.files.filter(file => file !== handle);
              visibleFiles = visibleFiles.filter(file => file !== handle);
            }
            selection.delete(handle);
            completed++;
            const item = document.createElement("li");
            item.textContent = `${copying ? "Copied" : "Moved"} ${handle.name} -> ${folder.name} / ${result.name} (${formatBytes(result.size)})`;
            history.prepend(item);
            while (history.children.length > 10) history.lastElementChild?.remove();
            restoreScroll();
          } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new Error(`${completed} of ${handles.length} files ${copying ? "copied" : "moved"}. Stopped at "${handle.name}". ${detail}`);
          }
        }
        const verb = copying ? "Copied" : "Moved";
        const done = handles.length === 1 ? `${verb} "${handles[0].name}" to ${folder.name} / ${transferred[0].destName}.`
          : `${verb} ${completed} files to ${folder.name}.`;
        message(done);
        transferResult(
          renamed.length ? `${done} ${renamed.length === 1 ? "A file with that name was already there, so" : `${renamed.length} names were already taken, so`} ${renamed.join(", ")}.` : done,
          renamed.length ? "warn" : "success",
        );
      }, true, true);
    } finally {
      if (transferred.length) {
        undoStack.push({ mode: copying ? "copy" : "move", destLabel: folder.name, items: transferred });
        while (undoStack.length > 10) undoStack.shift();
        sync();
      }
    }
    if (active) {
      if (completed) {
        const nextSelection = visibleFiles.find(handle => selection.has(handle))
          ?? (copying ? visibleFiles[(lastCopiedIndex + 1) % visibleFiles.length]
            : selected && visibleFiles.includes(selected) ? selected : visibleFiles[Math.min(index, visibleFiles.length - 1)])
          ?? null;
        selectFile(nextSelection, selection.size > 0);
      }
      if (focused instanceof HTMLElement && focused.isConnected && workspace.contains(focused)) {
        focused.focus({ preventScroll: true });
      } else {
        fileList.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      }
      restoreScroll();
      requestAnimationFrame(restoreScroll);
    }
  }

  async function ensureDirectoryAccess(dir: OrganizerDirectory) {
    if (typeof (dir as { queryPermission?: unknown }).queryPermission === "function") {
      await requestOrganizerDirectoryAccess(dir);
    }
  }

  async function undoLast() {
    if (operation || !undoStack.length) return;
    const entry = undoStack[undoStack.length - 1];
    const total = entry.items.length;
    const summaryItem = entry.items[entry.items.length - 1];
    let undoneCount = 0;
    video.pause();
    audio.pause();
    await run(async signal => {
      await ensureDirectoryAccess(entry.items[0].destDir);
      signal.throwIfAborted();
      if (entry.mode === "move") {
        await ensureDirectoryAccess(entry.items[0].sourceDir);
        signal.throwIfAborted();
      }
      for (let i = entry.items.length - 1; i >= 0; i--) {
        const item = entry.items[i];
        signal.throwIfAborted();
        cancel.disabled = false;
        if (entry.mode === "move") {
          const destHandle = await item.destDir.getFileHandle(item.destName);
          await moveOrganizerFile(item.destDir, destHandle, item.sourceDir, item.sourceName, signal, (stage, fraction) => {
            const fileProgress = stage === "copying" ? fraction / 2 : stage === "verifying" ? 0.5 + fraction / 2 : 1;
            progress.value = (undoneCount + fileProgress) / total;
            cancel.disabled = stage === "deleting";
            message(`Undoing ${undoneCount + 1} of ${total}: ${stage === "deleting" ? "Verified. Removing" : stage === "copying" ? "Restoring" : "Verifying"} ${item.sourceName} - ${Math.round(fraction * 100)}%`);
          });
        } else {
          progress.value = (undoneCount + 0.5) / total;
          await undoCopiedOrganizerFile(item.destDir, item.destName, item.size, item.lastModified, signal);
        }
        entry.items.splice(i, 1);
        undoneCount++;
        const logItem = document.createElement("li");
        logItem.textContent = `Undid ${entry.mode} ${item.sourceName} (${entry.destLabel} / ${item.destName})`;
        history.prepend(logItem);
        while (history.children.length > 10) history.lastElementChild?.remove();
      }
      if (!entry.items.length) undoStack.pop();
      const currentSource = source();
      if (entry.mode === "move" && currentSource && await currentSource.isSameEntry(summaryItem.sourceDir)) {
        sourceEntries = await readOrganizerDirectory(currentSource, signal);
        const restored = sourceEntries.files.find(file => file.name === summaryItem.sourceName) ?? null;
        renderSource(restored);
      }
      message(undoneCount === 1
        ? `Undid ${entry.mode} of "${summaryItem.sourceName}".`
        : `Undid ${entry.mode} of ${undoneCount} files.`);
    }, true);
  }

  function step(direction: number) {
    if (!visibleFiles.length || operation) return;
    const index = selected ? visibleFiles.indexOf(selected) : -1;
    selectFile(visibleFiles[(index + direction + visibleFiles.length) % visibleFiles.length]);
    fileList.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }

  for (const media of [image, video, audio]) {
    media.addEventListener("error", () => {
      if (!media.getAttribute("src") || (media instanceof HTMLImageElement
        ? !media.complete || media.naturalWidth > 0 : !media.error)) return;
      media.hidden = true;
      previewFallback.hidden = false;
      previewFallback.textContent = "This browser cannot preview this format. You can still transfer the original file.";
      sync();
    });
  }
  get<HTMLButtonElement>("source").addEventListener("click", () => void pickFolder("source"));
  get<HTMLButtonElement>("destination").addEventListener("click", () => void pickFolder("destination"));
  addSaved.addEventListener("click", () => {
    const pickDirectory = services.pickDirectory;
    if (!pickDirectory) return;
    void run(async signal => {
      const directory = await pickDirectory("destination");
      await saveDestination(directory, directory.name, signal);
    });
  });
  saveCurrent.addEventListener("click", () => {
    const directory = destination();
    if (directory) {
      void run(signal => saveDestination(directory, destinationStack.map(folder => folder.name).join(" / "), signal));
    }
  });
  savedRetry.addEventListener("click", () => void loadSavedDestinations());
  refresh.addEventListener("click", () => {
    void trees.source?.tree.refresh(pathOf("source"));
    void browse("source", sourceStack);
  });
  function onModeChange(event: Event) {
    if (!(event.target as HTMLInputElement).checked) return;
    if (isAudioMode()) {
      standardFilter = filter.value;
      filter.value = "audio";
    } else {
      filter.value = standardFilter;
    }
    renderSource();
    renderDestinations();
    renderSavedDestinations();
    sync();
  }
  for (const radio of [modeStandard, modeAudio]) {
    radio.addEventListener("change", onModeChange);
  }
  function onTransferChange(event: Event) {
    if (!(event.target as HTMLInputElement).checked) return;
    if (!isCopyMode()) consent.checked = false;
    renderDestinations();
    renderSavedDestinations();
    sync();
  }
  for (const radio of [transferMove, transferCopy]) {
    radio.addEventListener("change", onTransferChange);
  }
  autoplay.addEventListener("change", () => {
    if (!autoplay.checked) {
      audio.pause();
      playbackStatus.textContent = "";
    } else if (selected) {
      selectFile(selected, true);
    }
  });
  filter.addEventListener("change", () => renderSource());
  thumbnailSize.addEventListener("change", () => {
    stopHoverPreview();
    fileList.dataset.thumbnailSize = thumbnailSize.value;
  });
  multiple.addEventListener("change", () => {
    if (!multiple.checked) selectFile(selected);
  });
  selectAll.addEventListener("click", () => {
    visibleFiles.forEach(handle => selection.add(handle));
    selectFile(selected ?? visibleFiles[0] ?? null, true);
  });
  clearSelection.addEventListener("click", () => {
    selection.clear();
    selectionAnchor = null;
    selectFile(selected, true);
  });
  search.addEventListener("input", renderDestinations);
  consent.addEventListener("change", sync);
  previous.addEventListener("click", () => step(-1));
  restart.addEventListener("click", () => {
    const media = !audio.hidden ? audio : !video.hidden ? video : null;
    if (!media || operation) return;
    const version = previewVersion;
    playbackStatus.textContent = "";
    try {
      media.currentTime = 0;
      void media.play().catch(error => {
        if (version !== previewVersion || !active) return;
        logger.warn("Organizer preview restart failed:", error);
        playbackStatus.textContent = "Could not restart playback. Use the player controls to try again.";
      });
    } catch (error) {
      logger.warn("Organizer preview restart failed:", error);
      playbackStatus.textContent = "Could not restart playback. Use the player controls to try again.";
    }
  });
  next.addEventListener("click", () => step(1));
  undoBtn.addEventListener("click", () => void undoLast());
  cancel.addEventListener("click", () => {
    operation?.abort();
    message(isCopyMode() ? "Canceling. The source will be kept."
      : "Canceling. The source will be kept unless its verified removal has already begun.");
  });
  createProject.addEventListener("click", () => {
    const parent = destination();
    if (!parent) return;
    void run(async signal => {
      const folder = await createOrganizerFolder(parent, projectName.value);
      const entries = await readOrganizerDirectory(parent, signal);
      destinationEntries = entries.folders;
      search.value = "";
      naming = false;
      projectName.value = "";
      await trees.destination?.tree.refresh(pathOf("destination"));
      renderDestinations();
      message(`Folder "${folder.name}" is ready.`);
    });
  });
  newFolderButton.addEventListener("click", () => setNaming(true));
  cancelNewFolder.addEventListener("click", () => setNaming(false));
  projectName.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); createProject.click(); }
    else if (event.key === "Escape") { event.preventDefault(); setNaming(false); }
  });
  window.addEventListener("keydown", event => {
    if (!active || operation || event.repeat) return;
    const target = event.composedPath()[0];
    if (target instanceof HTMLElement && target.closest("input, select, textarea, [contenteditable]")) return;
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z") {
      if (undoStack.length) { event.preventDefault(); void undoLast(); }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (target instanceof HTMLElement && target.closest("video, audio")) return;
    if (/^[1-9]$/.test(event.key)) {
      if (target instanceof HTMLElement && target.closest("#organizer-saved-list")) return;
      const folder = visibleDestinations[Number(event.key) - 1];
      if (folder && selected && canTransfer()) { event.preventDefault(); void moveTo(folder); }
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      step(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.key === "r" || event.key === "R") {
      if (!restart.disabled) { event.preventDefault(); restart.click(); }
    }
  });
  window.addEventListener("beforeunload", event => {
    if (!moving) return;
    event.preventDefault();
    event.returnValue = "";
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && isAudioMode()) audio.pause();
  });

  get<HTMLElement>("unsupported").hidden = !!services.pickDirectory;
  renderDestinations();
  renderSavedDestinations();
  sync();

  function releaseThumbnails() {
    clearThumbnails();
    thumbnailObservers.forEach(observer => observer.disconnect());
    thumbnailObservers.length = 0;
  }

  // Collapse the panel to its title (handy while it's docked under an editor)
  panelToggle.addEventListener("click", () => {
    const collapsed = panel.toggleAttribute("data-collapsed");
    panelToggle.setAttribute("aria-expanded", String(!collapsed));
    panelToggle.setAttribute("aria-label", collapsed ? "Expand the folder panel" : "Collapse the folder panel");
  });

  /** Opens a folder as the source, then (optionally) its subfolder `path`, stopping at the deepest that exists. */
  async function openSource(directory: OrganizerDirectory, readOnly: boolean, path: string[] = []) {
    await run(async signal => {
      const stack = [directory];
      for (const name of path) {
        try {
          stack.push(await stack[stack.length - 1].getDirectoryHandle(name));
        } catch {
          break;
        }
      }
      signal.throwIfAborted();
      await readFolder("source", stack, signal);
      sourceReadOnly = readOnly;
    });
  }

  /** Opens `path` below `directory` as the destination (e.g. picked in an editor's Save to card), once idle. */
  async function openDestination(directory: OrganizerDirectory, path: string[]) {
    while (operation) await new Promise(resolve => setTimeout(resolve, 50));
    await run(async signal => {
      const stack = [directory];
      for (const name of path) stack.push(await stack[stack.length - 1].getDirectoryHandle(name));
      // The tree may not know the last folder yet (just created)
      const current = trees.destination;
      if (path.length && current?.root === directory) await current.tree.refresh(path.slice(0, -1));
      signal.throwIfAborted();
      await readFolder("destination", stack, signal);
    });
  }

  return {
    isMoving: () => moving,
    /** True while a folder read, move or copy is running. */
    isBusy: () => !!operation,
    setActive(value: boolean) {
      const wasShown = panelShown();
      active = value;
      if (!value) {
        if (!moving) operation?.abort();
        clearPreview();
        stopHoverPreview();
        if (!docked) releaseThumbnails();
      } else {
        // Coming back from a docked panel keeps its tiles; re-show the preview
        if (wasShown) selectFile(selected, true);
        else renderSource();
        if (!operation) void loadSavedDestinations();
        sync();
      }
    },
    /** The panel is (or stops being) shown in another workspace. */
    setDocked(value: boolean) {
      docked = value;
      panel.classList.toggle("is-docked", value);
      if (!value && !active) releaseThumbnails();
    },
    /** Badges files by name ("Editing", "In batch", "Saved"); an empty map clears them. */
    markFiles(next: Map<string, string>) {
      marks = next;
      tileHandles.forEach((handle, tile) => {
        const mark = marks.get(handle.name);
        if (mark) tile.dataset.mark = mark;
        else delete tile.dataset.mark;
      });
    },
    hasSource: () => sourceStack.length > 0,
    /** The folder whose files are shown. */
    currentSource: () => source() ?? null,
    /** The open destination folder, root first (empty: none chosen). */
    currentDestination: () => [...destinationStack],
    openDestination,
    /** Reads the shown folder again (e.g. after an export saved into it), keeping the selection by name. */
    async refreshSource() {
      const directory = source();
      if (!directory) return;
      await run(async signal => {
        const keep = new Set([...selection].map(handle => handle.name));
        const current = selected?.name;
        sourceEntries = await readOrganizerDirectory(directory, signal);
        selection.clear();
        sourceEntries.files.forEach(file => { if (keep.has(file.name)) selection.add(file); });
        renderSource(sourceEntries.files.find(file => file.name === current) ?? null);
      });
    },
    /** Scrolls the previewed file into view (e.g. on returning from an editor). */
    scrollToSelected() {
      fileList.querySelector(".organizer-file-preview")?.scrollIntoView({ block: "nearest" });
    },
    /** Asks for a source folder (read access only: browsing never needs more). */
    chooseSource: () => pickFolder("source", true),
    openSource,
    /** Picks this file in the panel (as a click would), e.g. after returning from an editor. */
    reveal(handle: FileSystemFileHandle) {
      if (visibleFiles.includes(handle)) selectFile(handle);
      sync();
    },
  };
}

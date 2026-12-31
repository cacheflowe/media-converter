// The folder workspace, wired together: the organizer's folder panel (column 1),
// the "Work on it" actions (column 2), Send to a project (column 3), and the
// trip from the folder into an editor or batch and back.
//
// While a file from the folder is open elsewhere, the folder panel docks into
// that workspace's [data-folder-panel-slot] with the open files marked;
// clicking another file in it brings the folder view back. Files opened any
// other way (drop, Choose files, a capture) send the panel home.
//
// While away, "Back to folder" sits above the editor and beside its finished
// result. While away, exports save into the destination folder open under Send
// to a project (the editors' Save to card shows it, and changing it there
// changes the destination). Exports saved into the folder being browsed show up there, marked Saved.
import { createFolderActions } from "./folderActions";
import { createFolderMemory, type FolderMemory } from "./folderMemory";
import { createFolderPanelDock } from "./folderPanelDock";
import type { createFileOrganizerWorkflow } from "./fileOrganizerWorkflow";
import { logger } from "./logger";
import { describeOutputTarget, getOutputFolder, linkOutputFolder, onOutputFolderChange, onOutputSave } from "./outputFolder";
import { rememberFileHandle } from "./projectStore";
import type { ToolkitRoot } from "./toolkitCore";
import { uiIcon } from "./uiKit";

type Organizer = ReturnType<typeof createFileOrganizerWorkflow>;
type Handle = FileSystemFileHandle;

export type FolderWorkspaceOptions = {
  root: ToolkitRoot;
  organizer: Organizer;
  /** Shows the folder workspace. */
  show: () => void;
  /** Opens files as a drop would (one file: its editor; several: a batch). */
  openFiles: (files: File[]) => Promise<void>;
  /** Opens videos on the timeline. */
  openTimeline: (files: File[]) => Promise<void>;
  /** The element of a workspace, to dock the panel into its slot. */
  workspaceElement: (kind: string) => HTMLElement | null;
  /** False (after telling the user why) while leaving the current work isn't safe. */
  canLeave: () => boolean;
  memory?: FolderMemory;
};

export function createFolderWorkspace(opts: FolderWorkspaceOptions) {
  const { root, organizer } = opts;
  const panel = root.getElementById("organizer-source-panel") as HTMLElement;
  const dock = createFolderPanelDock(panel);
  const memory = opts.memory ?? createFolderMemory();
  const supported = window.isSecureContext && "showDirectoryPicker" in window;
  const entry = root.getElementById("folder-entry") as HTMLElement | null;
  const continueButtons = [...root.querySelectorAll<HTMLButtonElement>(".folder-continue")];
  /** A file from the folder is open in another workspace (the panel follows it there). */
  let attached = false;
  let remembered: Awaited<ReturnType<FolderMemory["load"]>> = null;
  /** Badges for files open elsewhere ("Editing", ...), and names of exports saved into the folder. */
  let openMarks = new Map<string, string>();
  const savedNames = new Set<string>();
  /** The workspace the user is away in, while attached. */
  let away: HTMLElement | null = null;

  function syncMarks() {
    const marks = new Map<string, string>();
    savedNames.forEach((name) => marks.set(name, "Saved"));
    openMarks.forEach((mark, name) => marks.set(name, mark));
    organizer.markFiles(marks);
  }

  // "Back to folder": one bar above the workspaces, plus one beside each finished result
  function backButton(extraClass = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `secondary folder-back ${extraClass}`.trim();
    button.addEventListener("click", () => {
      if (!opts.canLeave()) return;
      opts.show();
      organizer.scrollToSelected();
    });
    return button;
  }
  const backBar = document.createElement("div");
  backBar.className = "folder-back-bar";
  backBar.hidden = true;
  const topBack = backButton("folder-back--top");
  backBar.append(topBack);
  (root.getElementById("loaded-file-section") as HTMLElement | null)?.prepend(backBar);
  const resultBacks: HTMLButtonElement[] = [];

  function folderLabel() {
    const folder = organizer.currentSource();
    return folder?.name ?? "folder";
  }

  function syncBack() {
    const label = folderLabel();
    backBar.hidden = !away;
    for (const button of [topBack, ...resultBacks]) {
      button.innerHTML = `${uiIcon("arrow-left")}<span>Back to 📂 ${label}</span>`;
      button.title = `Back to the folder ${label}`;
    }
  }

  /** Shows the back buttons in `workspace` (null: hides them). */
  function setAway(workspace: HTMLElement | null) {
    away = workspace;
    resultBacks.splice(0).forEach((button) => button.remove());
    // Beside each finished result (single-file editors and the timeline); those stay hidden until done
    workspace?.querySelectorAll<HTMLElement>(".success-note, #timeline-result").forEach((result) => {
      const button = backButton("folder-back--result");
      result.append(button);
      resultBacks.push(button);
    });
    syncBack();
  }

  /** An export saved into the folder being browsed: show it there, marked Saved. */
  async function noteSaved(names: string[], directory: FileSystemDirectoryHandle) {
    const folder = organizer.currentSource();
    if (!folder || !(await directory.isSameEntry(folder).catch(() => false))) return;
    names.forEach((name) => savedNames.add(name));
    await organizer.refreshSource();
    syncMarks();
  }
  onOutputSave((event) => {
    if (event.type === "saved") void noteSaved(event.names, event.directory);
  });

  // Exports go to the destination folder while a file from the folder is open
  const outputHint = root.getElementById("folder-actions-output") as HTMLElement;
  /** The user picked Stop using folder in an editor; choosing a destination again undoes it. */
  let useDownloads = false;
  /** The destination is being changed to match an editor's Save to card. */
  let followingOutput = false;

  function destinationTarget() {
    const [directory, ...below] = organizer.currentDestination();
    return directory ? { directory, path: below.map((folder) => folder.name) } : null;
  }

  function linkDestination() {
    const target = destinationTarget();
    return linkOutputFolder(target && useDownloads ? { directory: null, path: [] } : target);
  }

  function syncOutputHint() {
    const target = destinationTarget();
    const own = getOutputFolder();
    if (target && !useDownloads) {
      outputHint.textContent = `Exports save to 📁 ${[target.directory.name, ...target.path].join(" / ")}, the destination folder open under Send to a project.`;
    } else if (!target && own.directory) {
      outputHint.textContent = `Exports save to 📁 ${describeOutputTarget(own)}. Choose a destination folder under Send to a project to save them there instead.`;
    } else {
      outputHint.textContent = `Exports go to your browser's Downloads. ${target ? "Click a" : "Choose a destination"} folder under Send to a project to save them straight there.`;
    }
  }

  /** The Save to card changed the linked folder: open the same one as the destination. */
  async function followOutput() {
    if (followingOutput) return;
    followingOutput = true;
    try {
      const key = (target: { directory: FileSystemDirectoryHandle | null; path: string[] } | null) => target?.path.join("/");
      for (;;) {
        const output = getOutputFolder();
        const current = destinationTarget();
        if (!output.linked || !output.directory) break;
        if (current?.directory === output.directory && key(current) === key(output)) break;
        await organizer.openDestination(output.directory, output.path);
        // Go again only if the card changed meanwhile
        const next = getOutputFolder();
        if (next.directory === output.directory && key(next) === key(output)) break;
      }
    } finally {
      followingOutput = false;
      syncOutputHint();
    }
  }

  onOutputFolderChange((output) => {
    if (attached && output.linked) {
      useDownloads = !output.directory;
      if (output.directory) void followOutput();
    }
    syncOutputHint();
  });
  syncOutputHint();

  const actions = createFolderActions({
    root,
    onEdit: (file) => void open([file], "Editing"),
    onBatch: (files) => void open(files, "In batch"),
    onJoin: (files) => void open(files, "On timeline", true),
  });

  async function open(handles: Handle[], mark: string, timeline = false) {
    if (!handles.length || !opts.canLeave()) return;
    let files: File[];
    try {
      files = await Promise.all(handles.map(async (handle) => {
        const file = await handle.getFile();
        rememberFileHandle(file, handle);
        return file;
      }));
    } catch (error) {
      logger.error("Could not read the file:", error);
      return;
    }
    attached = true;
    openMarks = new Map(handles.map((handle) => [handle.name, mark]));
    syncMarks();
    await linkDestination();
    await (timeline ? opts.openTimeline(files) : opts.openFiles(files));
  }

  /** Forget the trip into an editor: files were opened another way, or the user went home. */
  function release() {
    attached = false;
    void linkOutputFolder(null);
    openMarks = new Map();
    syncMarks();
    setAway(null);
    if (dock.host()) {
      dock.undock();
      organizer.setDocked(false);
    }
  }

  // Clicking a file in the docked panel brings the folder view back, with that file picked
  panel.addEventListener(
    "click",
    (event) => {
      if (!dock.host() || !(event.target as Element).closest(".organizer-file")) return;
      if (!opts.canLeave()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      opts.show();
    },
    true,
  );

  function syncContinue() {
    const label = remembered ? [remembered.directory.name, ...remembered.path].join(" / ") : "";
    continueButtons.forEach((button) => {
      button.hidden = !supported || !remembered;
      button.textContent = remembered ? `or continue in 📂 ${label}` : "";
      button.title = remembered ? `Open ${label} again` : "";
    });
  }

  async function continueInFolder() {
    if (!remembered || !opts.canLeave()) return;
    const { directory, path } = remembered;
    if (!(await memory.requestAccess(directory))) {
      logger.warn("Folder access was not granted.");
      return;
    }
    opts.show();
    await organizer.openSource(directory, true, path);
  }

  if (entry) entry.hidden = !supported;
  continueButtons.forEach((button) => button.addEventListener("click", () => void continueInFolder()));
  root.getElementById("folder-open")?.addEventListener("click", () => {
    if (!opts.canLeave()) return;
    opts.show();
    void organizer.chooseSource();
  });
  syncContinue();
  if (supported) {
    void memory.load().then((folder) => {
      if (folder && !remembered) {
        remembered = folder;
        syncContinue();
      }
    });
  }

  return {
    /** The core calls this whenever the visible workspace changes. */
    onWorkspaceChange(kind: string) {
      if (kind === "organizer") {
        organizer.setActive(true);
        organizer.setDocked(false);
        dock.undock();
        attached = false;
        void linkOutputFolder(null);
        openMarks = new Map();
        syncMarks();
        setAway(null);
        return;
      }
      const target = attached ? opts.workspaceElement(kind) : null;
      if (target && dock.dockIn(target)) {
        organizer.setDocked(true);
        organizer.setActive(false);
        setAway(target);
      } else {
        setAway(null);
        organizer.setDocked(false);
        dock.undock();
        organizer.setActive(false);
      }
    },
    release,
    /** Browses a folder handed over another way (e.g. dropped on the start screen). */
    openFolder(directory: FileSystemDirectoryHandle) {
      if (!opts.canLeave()) return;
      opts.show();
      void organizer.openSource(directory, true);
    },
    // Organizer events
    selectionChanged(current: Handle | null, selection: Handle[]) {
      actions.update(current, selection, organizer.isBusy());
    },
    destinationChanged() {
      if (!followingOutput) useDownloads = false;
      syncOutputHint();
    },
    edit: (file: Handle) => void open([file], "Editing"),
    sourceChanged(stack: FileSystemDirectoryHandle[]) {
      if (!stack.length) return;
      remembered = { directory: stack[0], path: stack.slice(1).map((folder) => folder.name) };
      syncContinue();
      // "Saved" marks belong to the folder they were saved in
      if (savedNames.size) {
        savedNames.clear();
        syncMarks();
      }
      syncBack();
      void memory.save(stack);
    },
  };
}

export type FolderWorkspace = ReturnType<typeof createFolderWorkspace>;

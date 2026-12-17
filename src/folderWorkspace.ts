// The folder workspace, wired together: the organizer's folder panel (column 1),
// the "Work on it" actions (column 2), Send to a project (column 3), and the
// trip from the folder into an editor or batch and back.
//
// While a file from the folder is open elsewhere, the folder panel docks into
// that workspace's [data-folder-panel-slot] with the open files marked;
// clicking another file in it brings the folder view back. Files opened any
// other way (drop, Choose files, a capture) send the panel home.
import { createFolderActions } from "./folderActions";
import { createFolderMemory, type FolderMemory } from "./folderMemory";
import { createFolderPanelDock } from "./folderPanelDock";
import type { createFileOrganizerWorkflow } from "./fileOrganizerWorkflow";
import { logger } from "./logger";
import type { ToolkitRoot } from "./toolkitCore";

type Organizer = ReturnType<typeof createFileOrganizerWorkflow>;
type Handle = FileSystemFileHandle;

export type FolderWorkspaceOptions = {
  root: ToolkitRoot;
  organizer: Organizer;
  /** Shows the folder workspace. */
  show: () => void;
  /** Opens files as a drop would (one file: its editor; several: a batch). */
  openFiles: (files: File[]) => Promise<void>;
  /** Opens videos in Join clips. */
  openJoin: (files: File[]) => Promise<void>;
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

  const actions = createFolderActions({
    root,
    onEdit: (file) => void open([file], "Editing"),
    onBatch: (files) => void open(files, "In batch"),
    onJoin: (files) => void open(files, "In join", true),
  });

  async function open(handles: Handle[], mark: string, join = false) {
    if (!handles.length || !opts.canLeave()) return;
    let files: File[];
    try {
      files = await Promise.all(handles.map((handle) => handle.getFile()));
    } catch (error) {
      logger.error("Could not read the file:", error);
      return;
    }
    attached = true;
    organizer.markFiles(new Map(handles.map((handle) => [handle, mark])));
    await (join ? opts.openJoin(files) : opts.openFiles(files));
  }

  /** Forget the trip into an editor: files were opened another way, or the user went home. */
  function release() {
    attached = false;
    organizer.markFiles(new Map());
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
        organizer.markFiles(new Map());
        return;
      }
      const target = attached ? opts.workspaceElement(kind) : null;
      if (target && dock.dockIn(target)) {
        organizer.setDocked(true);
        organizer.setActive(false);
      } else {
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
    edit: (file: Handle) => void open([file], "Editing"),
    sourceChanged(stack: FileSystemDirectoryHandle[]) {
      if (!stack.length) return;
      remembered = { directory: stack[0], path: stack.slice(1).map((folder) => folder.name) };
      syncContinue();
      void memory.save(stack);
    },
  };
}

export type FolderWorkspace = ReturnType<typeof createFolderWorkspace>;

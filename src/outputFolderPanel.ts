// "Save to" cards (outputFolderCard() in templates/sharedCards.ts), one above
// each workspace's export button. They share one setting (src/outputFolder.ts):
// each shows where exports go and, opened, a folder tree to pick a subfolder,
// create one, choose another folder, or go back to browser downloads.
// Save confirmations appear as toasts.

import { logger } from "./logger";
import {
  bindOutputFolderDownloads,
  chooseOutputFolder,
  createOutputSubfolder,
  describeOutputTarget,
  getOutputFolder,
  loadOutputFolder,
  onOutputFolderChange,
  onOutputSave,
  outputFolderSupported,
  reconnectOutputFolder,
  setOutputFolder,
  setOutputPath,
  type OutputFolderState,
} from "./outputFolder";
import { createFolderTree, type FolderTree } from "./uiFolderTree";
import { uiToast } from "./uiKit";

type Toast = (message: string, tone?: "info" | "success" | "warn") => void;

function bindCard(card: HTMLDetailsElement, toast: Toast) {
  const q = <T extends HTMLElement>(selector: string) => {
    const found = card.querySelector<T>(selector);
    if (!found) throw new Error(`Output folder card is missing ${selector}`);
    return found;
  };
  const label = q<HTMLElement>(".output-folder-label");
  const summary = q<HTMLElement>(".output-folder-summary");
  const reconnect = q<HTMLElement>(".output-folder-reconnect");
  const reconnectButton = q<HTMLButtonElement>(".output-folder-reconnect-btn");
  const treeHost = q<HTMLElement>(".output-folder-tree");
  const newRow = q<HTMLElement>(".output-folder-new");
  const newName = q<HTMLInputElement>(".output-folder-new-name");
  const newCreate = q<HTMLButtonElement>(".output-folder-new-create");
  const newCancel = q<HTMLButtonElement>(".output-folder-new-cancel");
  const newButton = q<HTMLButtonElement>(".output-folder-new-btn");
  const chooseButton = q<HTMLButtonElement>(".output-folder-choose");
  const clearButton = q<HTMLButtonElement>(".output-folder-clear");
  const unsupported = q<HTMLElement>(".output-folder-unsupported");

  let tree: FolderTree | null = null;
  let treeFor: FileSystemDirectoryHandle | null = null;

  /** The tree is built when the card is open (folders are read only then). */
  function syncTree(s: OutputFolderState) {
    if (!card.open || !s.directory || s.permission !== "granted") {
      if (!s.directory || s.permission !== "granted") {
        tree = null;
        treeFor = null;
        treeHost.replaceChildren();
      }
      return;
    }
    if (tree && treeFor === s.directory) {
      // Subfolder changed in another card or on restore: follow it
      if (tree.getSelected().join("/") !== s.path.join("/")) void tree.reveal(s.path);
      return;
    }
    treeFor = s.directory;
    const built = createFolderTree({
      root: s.directory,
      label: "Folder to save exports in",
      selected: s.path,
      onSelect: (path) => setOutputPath(path),
      onError: (error) => logger.warn("Could not read a folder:", error),
    });
    tree = built;
    treeHost.replaceChildren(built.element);
    // The saved subfolder may have been renamed or removed since: fall back to the deepest one that exists
    void built.ready.then(async () => {
      const want = getOutputFolder().path;
      const shown = await built.reveal(want);
      if (tree === built && shown.join("/") !== want.join("/")) setOutputPath(shown);
    });
  }

  function render(s: OutputFolderState) {
    const set = s.directory !== null;
    const where = describeOutputTarget(s);
    label.textContent = where;
    card.title = set ? `Exports are saved to ${where}` : "Exports download to your browser's Downloads folder";
    card.classList.toggle("is-set", set);
    summary.textContent = s.linked
      ? set
        ? "This is the destination folder from your folder view, used while you work on files from there. Existing files are never overwritten."
        : "Exports download to your browser's Downloads folder while you work on files from this folder. Choose a folder to save them straight into it."
      : set
      ? "Every export and download is saved into the folder selected below until you change it. Existing files are never overwritten."
      : "Exports download to your browser's Downloads folder. Choose a folder to save them straight into a project.";
    const needsAccess = set && s.permission !== "granted";
    reconnect.hidden = !needsAccess;
    treeHost.hidden = !set || needsAccess;
    newButton.hidden = !set || needsAccess;
    clearButton.hidden = !set;
    chooseButton.textContent = set ? "Change folder…" : "Choose folder…";
    chooseButton.hidden = !outputFolderSupported();
    unsupported.hidden = outputFolderSupported() || set;
    if (!set || needsAccess) newRow.hidden = true;
    syncTree(s);
  }

  card.addEventListener("toggle", () => syncTree(getOutputFolder()));

  chooseButton.addEventListener("click", async () => {
    try {
      if (await chooseOutputFolder()) toast(`Exports will be saved to ${describeOutputTarget()}.`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), "warn");
    }
  });

  clearButton.addEventListener("click", async () => {
    await setOutputFolder(null);
    toast("Exports will download to your browser's Downloads folder again.");
  });

  reconnectButton.addEventListener("click", async () => {
    try {
      await reconnectOutputFolder();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), "warn");
    }
  });

  newButton.addEventListener("click", () => {
    newRow.hidden = false;
    newName.value = "";
    newName.focus();
  });
  newCancel.addEventListener("click", () => (newRow.hidden = true));
  async function create() {
    const parent = getOutputFolder().path;
    try {
      const path = await createOutputSubfolder(newName.value);
      newRow.hidden = true;
      await tree?.refresh(parent);
      await tree?.reveal(path);
      tree?.focus();
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), "warn");
    }
  }
  newCreate.addEventListener("click", () => void create());
  newName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void create();
    } else if (e.key === "Escape") {
      newRow.hidden = true;
    }
  });

  onOutputFolderChange(render);
  render(getOutputFolder());
}

/** Wires every "Save to" card under `root`, save toasts, and folder saving for download links. */
export function mountOutputFolderPanel(root: Document | ShadowRoot) {
  const toast: Toast = (message, tone = "info") => void uiToast(root, message, { tone });
  root.querySelectorAll<HTMLDetailsElement>("details[data-output-folder]").forEach((card) => bindCard(card, toast));
  onOutputSave((event) => {
    if (event.type === "saved") {
      const what = event.names.length === 1 ? event.names[0] : `${event.names.length} files`;
      toast(`Saved ${what} to ${event.where}.`, "success");
    } else {
      toast(`Couldn't save to the output folder (${event.error}) so the browser downloaded it instead.`, "warn");
    }
  });
  // Finished results' download buttons say when they save into a folder, and which one
  const targets = [...root.querySelectorAll<HTMLElement>("[data-save-target]")];
  const syncTargets = (s: OutputFolderState) =>
    targets.forEach((target) => {
      target.hidden = !s.directory;
      target.textContent = s.directory ? `to 📁 ${s.path.at(-1) ?? s.directory.name}` : "";
    });
  onOutputFolderChange(syncTargets);
  syncTargets(getOutputFolder());
  bindOutputFolderDownloads(root);
  void loadOutputFolder();
}

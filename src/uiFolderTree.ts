// Shared folder tree (`.ui-tree` in ui-kit.css): a file-explorer style tree of
// directories for picking a folder at any depth. Folders load lazily when
// expanded. Follows the ARIA tree pattern: one tab stop, arrow keys move
// (Right opens / steps in, Left closes / steps out), Home / End jump,
// Enter or Space picks the focused folder.
//
// Optional extras: a button at the end of every row (`rowAction`, e.g. "send
// here"; only the focused row's button is a tab stop) and a `trailer` row kept
// at the end of the selected folder's subfolders (e.g. "New folder").

/** The parts of a FileSystemDirectoryHandle the tree reads (easy to fake in tests and the gallery). */
export type FolderTreeDirectory = {
  readonly name: string;
  values(): AsyncIterable<{ readonly kind: string; readonly name: string }>;
};

export type FolderTreeOptions<D extends FolderTreeDirectory = FolderTreeDirectory> = {
  root: D;
  /** Accessible name for the tree. */
  label: string;
  /** Path of folder names below the root to select (and reveal) at first; [] is the root. */
  selected?: string[];
  /** `directories` runs from the root to the picked folder (the real handles). */
  onSelect?: (path: string[], directories: D[]) => void;
  /** Called when a folder can't be read (e.g. access was revoked). */
  onError?: (error: unknown) => void;
  /** Makes a button for the end of a folder's row (it gets `.ui-tree-action`); clicking it doesn't pick the folder. */
  rowAction?: (path: string[], directories: D[]) => HTMLButtonElement | null;
  /** A row kept last among the selected folder's subfolders (gets `.ui-tree-trailer`); the tree ignores its clicks and keys. */
  trailer?: HTMLElement;
  /** Called after a folder's subfolders are (re)loaded into the tree. */
  onLoad?: (path: string[]) => void;
};

type TreeNode<D extends FolderTreeDirectory = FolderTreeDirectory> = {
  directory: D;
  path: string[];
  item: HTMLLIElement;
  row: HTMLElement;
  group: HTMLUListElement;
  children: TreeNode<D>[] | null;
  loading: Promise<void> | null;
  parent: TreeNode<D> | null;
};

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true });

export function createFolderTree<D extends FolderTreeDirectory>(opts: FolderTreeOptions<D>) {
  type Node = TreeNode<D>;
  const tree = document.createElement("ul");
  tree.className = "ui-tree";
  tree.setAttribute("role", "tree");
  tree.setAttribute("aria-label", opts.label);

  let selected: Node;
  let focused: Node;

  function makeNode(directory: D, parent: Node | null): Node {
    const path = parent ? [...parent.path, directory.name] : [];
    const item = document.createElement("li");
    item.setAttribute("role", "treeitem");
    item.setAttribute("aria-expanded", "false");
    item.setAttribute("aria-selected", "false");
    item.setAttribute("aria-level", String(path.length + 1));
    item.tabIndex = -1;
    const row = document.createElement("div");
    row.className = "ui-tree-row";
    row.style.setProperty("--ui-tree-level", String(path.length));
    row.innerHTML = `<span class="ui-tree-toggle" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span><span class="ui-tree-icon" aria-hidden="true">📁</span>`;
    const name = document.createElement("span");
    name.className = "ui-tree-name";
    name.textContent = directory.name;
    row.append(name);
    const group = document.createElement("ul");
    group.setAttribute("role", "group");
    group.hidden = true;
    item.append(row, group);
    const node: Node = { directory, path, item, row, group, children: null, loading: null, parent };
    nodes.set(item, node);
    const action = opts.rowAction?.(path, chain(node));
    if (action) {
      action.classList.add("ui-tree-action");
      action.tabIndex = -1;
      row.append(action);
    }
    return node;
  }

  const nodes = new WeakMap<HTMLElement, Node>();
  const trailer = opts.trailer;
  if (trailer) {
    trailer.classList.add("ui-tree-trailer");
    trailer.setAttribute("role", "none");
  }
  const rootNode = makeNode(opts.root, null);
  tree.append(rootNode.item);
  selected = rootNode;
  rootNode.item.setAttribute("aria-selected", "true");
  focused = rootNode;
  rootNode.item.tabIndex = 0;
  actionOf(rootNode)?.setAttribute("tabindex", "0");

  async function readFolders(directory: D) {
    const folders: D[] = [];
    for await (const entry of directory.values()) {
      // Hidden folders (".git", ".cache", …) stay out of the way
      if (entry.kind === "directory" && !entry.name.startsWith(".")) folders.push(entry as unknown as D);
    }
    return folders.sort(byName);
  }

  function load(node: Node) {
    node.loading ??= (async () => {
      try {
        const folders = await readFolders(node.directory);
        node.children = folders.map((directory) => makeNode(directory, node));
        node.group.replaceChildren(...node.children.map((child) => child.item));
      } catch (error) {
        node.children = [];
        node.group.replaceChildren();
        opts.onError?.(error);
      }
      node.item.classList.toggle("is-leaf", !node.children!.length);
      if (!node.children!.length) node.item.removeAttribute("aria-expanded");
      if (node === selected) placeTrailer();
      opts.onLoad?.([...node.path]);
    })();
    return node.loading;
  }

  const isExpanded = (node: Node) => node.item.getAttribute("aria-expanded") === "true";

  async function setExpanded(node: Node, expanded: boolean) {
    if (expanded) await load(node);
    if (!node.children?.length) return;
    node.item.setAttribute("aria-expanded", String(expanded));
    node.item.querySelector(".ui-tree-icon")!.textContent = expanded ? "📂" : "📁";
    node.group.hidden = !expanded;
  }

  function actionOf(node: Node) {
    return node.row.querySelector<HTMLElement>(":scope > .ui-tree-action");
  }

  function setFocus(node: Node, move = true) {
    focused.item.tabIndex = -1;
    actionOf(focused)?.setAttribute("tabindex", "-1");
    focused = node;
    node.item.tabIndex = 0;
    // Tab from the focused folder reaches its row button, and no other
    actionOf(node)?.setAttribute("tabindex", "0");
    if (move) node.item.focus();
  }

  /** Keeps the trailer last in the selected folder's group, shown even when it has no subfolders. */
  function placeTrailer() {
    if (!trailer) return;
    trailer.style.setProperty("--ui-tree-level", String(selected.path.length + 1));
    selected.group.append(trailer);
    if (selected.children && !selected.children.length) selected.group.hidden = false;
  }

  function select(node: Node, notify = true) {
    selected.item.setAttribute("aria-selected", "false");
    // A folder without subfolders only showed its group for the trailer
    if (selected !== node && selected.children && !selected.children.length) selected.group.hidden = true;
    selected = node;
    node.item.setAttribute("aria-selected", "true");
    placeTrailer();
    if (notify) opts.onSelect?.([...node.path], chain(node));
  }

  /** The directories from the root down to `node`. */
  function chain(node: Node) {
    const list: D[] = [];
    for (let at: Node | null = node; at; at = at.parent) list.unshift(at.directory);
    return list;
  }

  /** Items currently shown, top to bottom. */
  function visible() {
    const list: Node[] = [];
    const walk = (node: Node) => {
      if (node.item.hidden) return;
      list.push(node);
      if (isExpanded(node)) node.children?.forEach(walk);
    };
    walk(rootNode);
    return list;
  }

  const nodeFrom = (target: EventTarget | null) => {
    const item = (target as Element | null)?.closest?.("[role=treeitem]");
    return item ? nodes.get(item as HTMLElement) ?? null : null;
  };

  /** Clicks and keys in a row button or the trailer belong to them, not the tree. */
  const ownedElsewhere = (target: EventTarget | null) => !!(target as Element | null)?.closest?.(".ui-tree-action, .ui-tree-trailer");

  tree.addEventListener("click", (e) => {
    if (ownedElsewhere(e.target)) return;
    const node = nodeFrom(e.target);
    if (!node) return;
    e.stopPropagation();
    setFocus(node);
    if ((e.target as Element).closest(".ui-tree-toggle")) {
      void setExpanded(node, !isExpanded(node));
      return;
    }
    select(node);
    if (!isExpanded(node)) void setExpanded(node, true);
  });

  tree.addEventListener("keydown", async (e) => {
    if (ownedElsewhere(e.target)) return;
    const node = focused;
    const list = visible();
    const at = list.indexOf(node);
    let handled = true;
    switch (e.key) {
      case "ArrowDown":
        if (at < list.length - 1) setFocus(list[at + 1]);
        break;
      case "ArrowUp":
        if (at > 0) setFocus(list[at - 1]);
        break;
      case "Home":
        setFocus(list[0]);
        break;
      case "End":
        setFocus(list[list.length - 1]);
        break;
      case "ArrowRight":
        if (!isExpanded(node)) await setExpanded(node, true);
        else if (node.children?.length) setFocus(node.children[0]);
        break;
      case "ArrowLeft":
        if (isExpanded(node)) await setExpanded(node, false);
        else if (node.parent) setFocus(node.parent);
        break;
      case "Enter":
      case " ":
        select(node);
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  });

  function nodeAt(path: string[]) {
    let node: Node | undefined = rootNode;
    for (const name of path) node = node?.children?.find((child) => child.directory.name === name);
    return node;
  }

  /** Expands down to `path` and selects (and opens) that folder; stops at the deepest folder that exists. */
  async function reveal(path: string[], notify = false) {
    let node = rootNode;
    for (const name of path) {
      await setExpanded(node, true);
      const next = node.children?.find((child) => child.directory.name === name);
      if (!next) break;
      node = next;
    }
    select(node, notify || node.path.length !== path.length);
    setFocus(node, false);
    // Show what's inside, as a click would
    await setExpanded(node, true);
    return [...node.path];
  }

  const ready = load(rootNode).then(() => setExpanded(rootNode, true)).then(() => reveal(opts.selected ?? []));

  return {
    element: tree,
    /** Resolves once the root's folders and the initial selection are shown. */
    ready,
    reveal,
    getSelected: () => [...selected.path],
    /** The directories from the root down to the selected folder. */
    getSelectedDirectories: () => chain(selected),
    /** Reloads one folder's subfolders (e.g. after creating one), keeping it open. */
    async refresh(path: string[]) {
      const node = nodeAt(path);
      if (!node) return;
      node.loading = null;
      node.children = null;
      await setExpanded(node, true);
    },
    focus: () => focused.item.focus(),
    /** The loaded subfolders of the folder at `path` (empty until it has been opened). Hide an `item` to filter it out. */
    children: (path: string[]) =>
      (nodeAt(path)?.children ?? []).map((child) => ({ name: child.directory.name, item: child.item, row: child.row })),
  };
}

export type FolderTree<D extends FolderTreeDirectory = FolderTreeDirectory> = ReturnType<typeof createFolderTree<D>>;

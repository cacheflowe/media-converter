// Shared media grid (`.ui-media-grid` in ui-kit.css): thumbnail tiles for
// images, video and audio files. Thumbnails load lazily (two at a time, only
// once a tile scrolls into view). Clicking a tile opens it; each tile's
// checkbox adds it to a selection for opening several files at once.
import { logger } from "./logger";
import { uiIcon } from "./uiKit";
import { createVideoThumbnail } from "./videoThumbnail";

export type MediaGridKind = "image" | "video" | "audio";

export type MediaGridItem = {
  name: string;
  kind: MediaGridKind;
  /** Reads the file (called for thumbnails and when opening). */
  getFile(): Promise<File>;
};

export type MediaGridOptions<T extends MediaGridItem> = {
  /** Accessible name for the grid. */
  label: string;
  onOpen?: (item: T) => void;
  onSelectionChange?: (items: T[]) => void;
};

export function createMediaGrid<T extends MediaGridItem>(opts: MediaGridOptions<T>) {
  const grid = document.createElement("div");
  grid.className = "ui-media-grid";
  grid.setAttribute("role", "list");
  grid.setAttribute("aria-label", opts.label);

  let items: T[] = [];
  const selected = new Set<T>();
  let abort = new AbortController();
  let observer: IntersectionObserver | null = null;
  const urls: string[] = [];
  const queue: (() => Promise<void>)[] = [];
  let running = 0;

  function drain(signal: AbortSignal) {
    while (running < 2 && !signal.aborted) {
      const job = queue.shift();
      if (!job) return;
      running++;
      void job().finally(() => {
        running--;
        drain(signal);
      });
    }
  }

  function clear() {
    abort.abort();
    abort = new AbortController();
    observer?.disconnect();
    observer = null;
    queue.length = 0;
    urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
    grid.replaceChildren();
  }

  const notify = () => opts.onSelectionChange?.(items.filter((item) => selected.has(item)));

  function tile(item: T, signal: AbortSignal) {
    const cell = document.createElement("div");
    cell.className = "ui-media-tile";
    cell.setAttribute("role", "listitem");
    cell.dataset.kind = item.kind;

    const open = document.createElement("button");
    open.type = "button";
    open.className = "ui-media-tile-open";
    open.title = `Open ${item.name}`;
    const thumb = document.createElement("span");
    thumb.className = "ui-media-tile-thumb";
    thumb.innerHTML = uiIcon(item.kind === "image" ? "image" : item.kind === "video" ? "video" : "audio");
    const name = document.createElement("span");
    name.className = "ui-media-tile-name";
    name.textContent = item.name;
    const badge = document.createElement("span");
    badge.className = "ui-media-tile-badge";
    badge.textContent = item.kind.toUpperCase();
    open.append(thumb, badge, name);
    open.addEventListener("click", () => opts.onOpen?.(item));

    const pick = document.createElement("label");
    pick.className = "ui-media-tile-pick";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = selected.has(item);
    box.setAttribute("aria-label", `Select ${item.name}`);
    box.addEventListener("change", () => {
      if (box.checked) selected.add(item);
      else selected.delete(item);
      cell.classList.toggle("is-selected", box.checked);
      notify();
    });
    pick.append(box);
    cell.classList.toggle("is-selected", box.checked);
    cell.append(open, pick);

    if (item.kind !== "audio") {
      (cell as HTMLElement & { loadThumb?: () => void }).loadThumb = () => {
        queue.push(async () => {
          try {
            const file = await item.getFile();
            if (signal.aborted) return;
            let src: string;
            if (item.kind === "video") {
              src = await createVideoThumbnail(file, signal);
            } else {
              src = URL.createObjectURL(file);
            }
            if (signal.aborted) return;
            urls.push(src);
            const img = document.createElement("img");
            img.alt = "";
            img.decoding = "async";
            img.addEventListener("load", () => thumb.replaceChildren(img), { once: true });
            img.src = src;
          } catch (error) {
            if (!signal.aborted) {
              logger.warn(`No preview for "${item.name}":`, error);
              badge.textContent = `${item.kind.toUpperCase()} · No preview`;
            }
          }
        });
        drain(signal);
      };
    }
    return cell;
  }

  return {
    element: grid,
    /** Shows these files (keeps the selection of any that are still listed). */
    setItems(next: T[]) {
      clear();
      items = next;
      for (const item of [...selected]) if (!next.includes(item)) selected.delete(item);
      const signal = abort.signal;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer?.unobserve(entry.target);
            (entry.target as HTMLElement & { loadThumb?: () => void }).loadThumb?.();
          }
        },
        { rootMargin: "200px" },
      );
      const cells = next.map((item) => tile(item, signal));
      grid.replaceChildren(...cells);
      cells.forEach((cell) => observer!.observe(cell));
      notify();
    },
    getSelected: () => items.filter((item) => selected.has(item)),
    clearSelection() {
      selected.clear();
      grid.querySelectorAll<HTMLInputElement>(".ui-media-tile-pick input").forEach((box) => (box.checked = false));
      grid.querySelectorAll(".ui-media-tile.is-selected").forEach((cell) => cell.classList.remove("is-selected"));
      notify();
    },
    /** Stops thumbnail work and releases previews. */
    dispose() {
      clear();
      items = [];
      selected.clear();
    },
  };
}

export type MediaGrid<T extends MediaGridItem = MediaGridItem> = ReturnType<typeof createMediaGrid<T>>;

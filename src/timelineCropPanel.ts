// Cropping a clip in the timeline workspace: while it's open, the preview shows the
// clip's whole picture with the crop box on it (src/cropEditor.ts). The timeline
// (src/timelineWorkflow.ts) owns the crops, so they share its undo.
import { createCropEditor } from "./cropEditor";
import { resizeLocked, shownArea, toFractions, toPixels, WHOLE, type CropArea, type PieceCrop } from "./timelineCrop";
import type { TimelinePiece } from "./timelineEdit";
import type { ToolkitRoot } from "./toolkitCore";

export interface TimelineCropDeps {
  root: ToolkitRoot;
  stage: HTMLCanvasElement;
  /** The clip under the playhead. */
  getPiece(): TimelinePiece | undefined;
  /** Width / height of the output. */
  getAspect(): number;
  /** `push` is an undo step (repeats of one `kind` join up); `replace` continues the last one. */
  store(piece: TimelinePiece, crop: PieceCrop | undefined, how: "push" | "replace", kind?: string): void;
  applyToAll(crop: PieceCrop | undefined): void;
  /** Cropping started or stopped: the preview changes between the whole picture and the output. */
  onToggle(redraw: boolean): void;
  message(text: string): void;
}

const MIN_BOX = 16;

export function createTimelineCropPanel(deps: TimelineCropDeps) {
  const { root, stage } = deps;
  const get = <T extends HTMLElement>(id: string) => {
    const element = root.getElementById(`timeline-crop-${id}`);
    if (!element) throw new Error(`Missing timeline control #timeline-crop-${id}.`);
    return element as T;
  };
  const panel = get<HTMLElement>("editor");
  const host = get<HTMLElement>("host");
  const lock = get<HTMLInputElement>("lock");
  const info = get<HTMLElement>("info");
  /** The clip being cropped. */
  let target: number | null = null;
  /** The box moved in this drag, so its undo step exists. */
  let dragging = false;

  const piece = () => {
    const current = deps.getPiece();
    return current && current.id === target ? current : undefined;
  };
  const areaOf = ({ clip, crop }: TimelinePiece) => shownArea(crop, clip, deps.getAspect()) ?? WHOLE;
  /** The box in whole pixels, as the crop editor wants it. */
  function box(): CropArea {
    const current = piece();
    if (!current) return { ...WHOLE };
    const { x, y, width, height } = toPixels(areaOf(current), current.clip);
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
  }

  const editor = createCropEditor({
    container: host,
    getSourceSize: () => piece()?.clip ?? { width: 0, height: 0 },
    getCrop: box,
    setCrop(next) {
      const current = piece();
      if (!current) return;
      const before = box();
      const { clip } = current;
      const moved = next.width === before.width && next.height === before.height;
      let area = toFractions(next, clip);
      if (moved) {
        // Moving keeps the exact size, without rounding
        const exact = areaOf(current);
        area = { ...exact, x: Math.min(1 - exact.width, area.x), y: Math.min(1 - exact.height, area.y) };
      } else if (lock.checked) area = toFractions(resizeLocked(next, before, deps.getAspect(), clip), clip);
      const drag = editor.isDragging();
      deps.store(current, lock.checked ? area : { ...area, free: true }, drag && dragging ? "replace" : "push", drag ? "" : `crop-${current.id}`);
      dragging = drag;
      update();
    },
    onCommit: () => { dragging = false; },
    getLoupeSource: () => stage,
    minSize: MIN_BOX,
    moveAnywhere: true,
  });

  // A drag that ended where it began commits nothing, and must not pass its step on to the next
  host.addEventListener("pointerdown", () => { dragging = false; }, true);
  for (const element of [host, panel]) {
    element.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
      // On the box these must not delete the clip
      else if (element !== host || (event.key !== "Delete" && event.key !== "Backspace")) return;
      event.preventDefault();
      event.stopPropagation();
    });
  }

  /** Lays the box's host exactly over the picture, which the stage may show with room beside it. */
  function placeHost() {
    const { clientWidth, clientHeight, width, height } = stage;
    if (!clientWidth || !clientHeight) return;
    const scale = Math.min(clientWidth / width, clientHeight / height);
    const [w, h] = [width * scale, height * scale];
    Object.assign(host.style, {
      left: `${stage.offsetLeft + (clientWidth - w) / 2}px`, top: `${stage.offsetTop + (clientHeight - h) / 2}px`,
      width: `${w}px`, height: `${h}px`,
    });
  }
  new ResizeObserver(() => { if (target !== null) placeHost(); }).observe(stage);

  /** Shows the current state. Closes when another clip is under the playhead. */
  function update(redraw = false) {
    if (target === null) return;
    const current = piece();
    if (!current) {
      close(redraw);
      return;
    }
    lock.checked = !current.crop?.free;
    const { width, height } = box();
    info.textContent = `${width} x ${height} of ${current.clip.width} x ${current.clip.height} pixels`;
    placeHost();
    editor.render();
  }

  function open() {
    const current = deps.getPiece();
    if (!current) return;
    target = current.id;
    dragging = false;
    panel.hidden = host.hidden = false;
    // Where the shapes differ, opening it already crops to fill the frame, as the box shows
    const { width, height } = current.clip;
    if (!current.crop && Math.abs(width / height / deps.getAspect() - 1) > 0.005) deps.store(current, { ...WHOLE }, "push");
    deps.onToggle(true);
    editor.setVisible(true);
    update();
  }

  function close(redraw = true) {
    if (target === null) return;
    target = null;
    panel.hidden = host.hidden = true;
    editor.setVisible(false);
    deps.onToggle(redraw);
  }

  lock.addEventListener("change", () => {
    const current = piece();
    if (!current) return;
    const area = areaOf(current);
    deps.store(current, lock.checked ? area : { ...area, free: true }, "push");
    update();
  });
  get("all").addEventListener("click", () => {
    const current = piece();
    if (current) deps.applyToAll(current.crop);
  });
  get("whole").addEventListener("click", () => {
    const current = piece();
    if (!current) return;
    if (current.crop) deps.store(current, undefined, "push");
    close();
    deps.message("This clip shows its whole picture again.");
  });
  get("done").addEventListener("click", () => close());

  return {
    update,
    close,
    toggle: () => (target === null ? open() : close()),
    isOpen: () => target !== null,
  };
}

// Shift slows a drag for exact placement. Shared by everything with a draggable
// handle, so it feels the same everywhere: src/uiTimeline.ts, src/uiClipStrip.ts,
// sliders (uiBindRanges() in src/uiKit.ts) and the crop editors.
//
// Drags must add up movement (`value += dx * rate`) rather than follow the
// pointer's position, so pressing or releasing Shift midway doesn't jump.

/** How much Shift slows a drag. */
export const FINE_DRAG_SLOWDOWN = 8;
/** Touch and pen have no Shift: dragging this far down slows just as much. */
const FINE_DRAG_PX = 120;

/** 0 for a plain drag, up to 1 for the slowest. `startY`: where the drag began. */
export function dragFineness(e: PointerEvent, startY: number): number {
  if (e.shiftKey) return 1;
  return e.pointerType === "mouse" ? 0 : Math.min(1, Math.max(0, (e.clientY - startY) / FINE_DRAG_PX));
}

/** What to multiply a drag's movement by: 1, down to 1/FINE_DRAG_SLOWDOWN. */
export const fineDragRate = (fineness: number) => 1 + (1 / FINE_DRAG_SLOWDOWN - 1) * fineness;

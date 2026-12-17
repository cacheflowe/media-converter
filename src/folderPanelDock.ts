// Moves one element (the folder panel) between placeholders. Each workspace
// marks where the panel goes with an empty [data-folder-panel-slot] element,
// so the layout lives in the templates: move the slot to move the panel.
// The element itself moves (not a copy), so its listeners and state come along.

export function createFolderPanelDock(panel: HTMLElement) {
  const home = panel.parentElement;
  if (!home) throw new Error("The folder panel needs a home slot.");
  let host: HTMLElement | null = null;

  return {
    /** Shows the panel in `workspace`'s slot; false if that workspace has none. */
    dockIn(workspace: HTMLElement) {
      const slot = workspace.querySelector<HTMLElement>("[data-folder-panel-slot]");
      if (!slot || slot === home) return false;
      if (panel.parentElement !== slot) slot.append(panel);
      host = workspace;
      return true;
    },
    /** Puts the panel back in its home slot. */
    undock() {
      if (panel.parentElement !== home) home.append(panel);
      host = null;
    },
    /** The workspace the panel is docked in, if any. */
    host: () => host,
  };
}

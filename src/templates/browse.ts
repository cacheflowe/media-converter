// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon } from "../uiKit";

/** Folder browser workspace (`src/folderBrowserWorkflow.ts`): folder tree + media grid. */
export const BROWSE_MARKUP = /*html*/ `        <section id="browse-workspace" style="display: none" aria-labelledby="browse-title">
          <h2 id="browse-title">Open from a folder</h2>
          <p class="ui-hint">Click a file to edit it. Tick several to batch convert them (or join videos).</p>
          <div class="browse-layout">
            <div class="browse-folders">
              <button type="button" id="browse-change" class="secondary outline ui-btn-sm">📂 Change folder</button>
              <div id="browse-tree" class="ui-tree-frame browse-tree"></div>
            </div>
            <div class="browse-files">
              <div class="browse-toolbar">
                <p id="browse-path" class="ui-path"></p>
                <div class="ui-segmented" role="radiogroup" aria-label="Show files">
                  <label class="ui-segmented-item"><input type="radio" name="browse-filter" value="all" checked /><span>All media</span></label>
                  <label class="ui-segmented-item"><input type="radio" name="browse-filter" value="image" /><span>${uiIcon("image")}Images</span></label>
                  <label class="ui-segmented-item"><input type="radio" name="browse-filter" value="video" /><span>${uiIcon("video")}Video</span></label>
                  <label class="ui-segmented-item"><input type="radio" name="browse-filter" value="audio" /><span>${uiIcon("audio")}Audio</span></label>
                </div>
              </div>
              <div class="browse-selection">
                <p id="browse-summary" class="ui-hint" role="status"></p>
                <div class="ui-toolbar ui-toolbar--compact">
                  <button type="button" id="browse-open-selected" class="ui-btn-sm" disabled>Open selected</button>
                  <button type="button" id="browse-clear" class="secondary outline ui-btn-sm" disabled>Clear selection</button>
                </div>
              </div>
              <div id="browse-grid"></div>
            </div>
          </div>
        </section>`;

/** Bar above an opened file: back to its folder, and previous / next file there. */
export const BROWSE_BAR_MARKUP = /*html*/ `        <div id="browse-bar" class="browse-bar" hidden>
          <button type="button" id="browse-back" class="secondary outline ui-btn-sm">${uiIcon("prev")}<span id="browse-back-label">Back to folder</span></button>
          <span id="browse-position" class="ui-hint"></span>
          <span class="ui-toolbar ui-toolbar--compact browse-step">
            <button type="button" id="browse-prev" class="secondary outline ui-btn-sm" aria-label="Previous file">${uiIcon("prev")}Previous</button>
            <button type="button" id="browse-next" class="secondary outline ui-btn-sm" aria-label="Next file">Next${uiIcon("next")}</button>
          </span>
        </div>`;

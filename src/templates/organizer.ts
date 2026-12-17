// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon } from "../uiKit";
import { configCard } from "./sharedCards";

/** File organizer workspace (`src/fileOrganizerWorkflow.ts`). */
export const ORGANIZER_MARKUP = /*html*/ `        <section id="organizer-workspace" style="display: none" aria-labelledby="organizer-title">
          <h2 id="organizer-title">Organize files</h2>
          <p class="ui-hint">Pick a source folder and a destination with project subfolders. Preview a file, then move or copy it to a project.</p>
          <p id="organizer-unsupported" class="ui-callout ui-callout--warn" hidden>
            Folder access requires desktop Chrome or Edge over HTTPS or localhost.
            If folder access is blocked in an embed, open the standalone app instead.
          </p>
          <article class="info-card organizer-settings">
            <fieldset id="organizer-settings-fields">
              <div class="organizer-setting">
                <span class="ui-field-label" id="organizer-mode-label">Working on</span>
                <div class="ui-segmented" role="radiogroup" aria-labelledby="organizer-mode-label" aria-describedby="organizer-mode-hint">
                  <label class="ui-segmented-item">
                    <input type="radio" name="organizer-mode" id="organizer-mode-standard" value="standard" checked />
                    <span>${uiIcon("media")}Images &amp; video</span>
                  </label>
                  <label class="ui-segmented-item">
                    <input type="radio" name="organizer-mode" id="organizer-mode-audio" value="audio" />
                    <span>${uiIcon("audio")}Audio samples</span>
                  </label>
                </div>
                <p id="organizer-mode-hint" class="ui-hint">Audio samples lists audio in one column and auditions each sound as you browse.</p>
              </div>
              <div class="organizer-setting">
                <span class="ui-field-label" id="organizer-transfer-label">When sending files</span>
                <div class="ui-segmented" role="radiogroup" aria-labelledby="organizer-transfer-label">
                  <label class="ui-segmented-item" data-tone="danger">
                    <input type="radio" name="organizer-transfer" id="organizer-transfer-move" value="move" checked />
                    <span>Move</span>
                    <small>Removes originals after verifying</small>
                  </label>
                  <label class="ui-segmented-item">
                    <input type="radio" name="organizer-transfer" id="organizer-transfer-copy" value="copy" />
                    <span>Copy</span>
                    <small>Keeps originals</small>
                  </label>
                </div>
                <p id="organizer-safety" class="ui-callout ui-callout--danger">
                  Each move copies and verifies every byte before permanently deleting the source, without the Recycle Bin.
                  Existing filenames are blocked, not overwritten. Keep this tab open and avoid editing either folder during a move.
                  Canceled or failed moves may leave a destination copy.
                </p>
                <label id="organizer-consent-label" class="organizer-consent">
                  <input type="checkbox" id="organizer-consent" aria-describedby="organizer-safety" />
                  Enable moves: I understand that source deletion is permanent.
                </label>
              </div>
            </fieldset>
          </article>
          <div class="organizer-feedback">
            <p id="organizer-status" role="status" aria-live="polite">Choose your source and destination folders to get started.</p>
            <button type="button" id="organizer-undo" class="secondary outline ui-btn-sm" disabled>${uiIcon("undo")}Undo <kbd class="ui-kbd">Ctrl+Z</kbd></button>
            <button type="button" id="organizer-cancel" class="secondary outline" hidden>Cancel</button>
          </div>
          <div class="organizer-progress"><progress id="organizer-progress" max="1" hidden aria-label="File transfer progress"></progress></div>
          <div class="workshop-layout organizer-columns">
            <div class="workshop-sidebar">
              <h3 class="column-heading"><span class="column-step">1</span>Source folder</h3>
              <article class="info-card">
                <header class="card-header">Files to sort</header>
                <fieldset id="organizer-source-fields">
                  <details id="organizer-audio-guide" class="ui-disclosure organizer-audio-guide" hidden open>
                    <summary>How to collect samples</summary>
                    <ol class="ui-hint">
                      <li>Choose a source folder and browse its subfolders. The list shows audio files in the current folder.</li>
                      <li>Select a sound to preview it. Use Previous / Next or the left and right arrow keys to audition others. If auto-play is blocked, press play in the audio player.</li>
                      <li>Choose a destination folder, then click a project folder to send your selection. After a successful copy, the next sample is selected.</li>
                    </ol>
                    <p class="ui-hint">Pick <strong>Copy</strong> above to keep originals in the sample pack, or <strong>Move</strong> to take them out.</p>
                  </details>
                  <button type="button" id="organizer-source" class="secondary organizer-wide">📂 Choose source folder</button>
                  <p id="organizer-source-path" class="ui-path"></p>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="organizer-source-up" class="secondary outline">${uiIcon("arrow-up")}Up a folder</button>
                    <button type="button" id="organizer-refresh" class="secondary outline">${uiIcon("refresh")}Refresh</button>
                  </div>
                  <label id="organizer-autoplay-label" class="ui-switch" hidden>
                    <input type="checkbox" role="switch" id="organizer-autoplay" checked /> Auto-play selected audio
                  </label>
                  <div id="organizer-source-folders" class="ui-chip-list" aria-label="Source subfolders"></div>
                  <div class="organizer-view-options">
                    <div>
                      <label for="organizer-filter">Show files</label>
                      <select id="organizer-filter">
                        <option value="media" selected>Images, video &amp; audio</option>
                        <option value="image">Images</option>
                        <option value="video">Video</option>
                        <option value="audio">Audio</option>
                        <option value="all">All files</option>
                      </select>
                    </div>
                    <div>
                      <label for="organizer-thumbnail-size">Thumbnail size</label>
                      <select id="organizer-thumbnail-size">
                        <option value="small">Small</option>
                        <option value="medium" selected>Medium</option>
                        <option value="large">Large</option>
                      </select>
                    </div>
                  </div>
                  <div class="organizer-selection">
                    <p id="organizer-summary" class="ui-hint"></p>
                    <label class="ui-switch"><input type="checkbox" role="switch" id="organizer-multiple" /> Select multiple files</label>
                    <div class="ui-toolbar ui-toolbar--compact">
                      <button type="button" id="organizer-select-all" class="secondary outline">Select all shown</button>
                      <button type="button" id="organizer-clear-selection" class="secondary outline">Clear selection</button>
                    </div>
                  </div>
                  <div id="organizer-files" class="organizer-files" data-thumbnail-size="medium" role="group" aria-label="Source files"></div>
                  <details class="ui-disclosure">
                    <summary>Selection tips</summary>
                    <small class="ui-hint">Click to select and preview. Ctrl/Cmd-click toggles selection; Shift-click selects a range. Enable Select multiple files to toggle with ordinary clicks. <span id="organizer-video-hint">Hover or keyboard-focus videos for muted playback.</span></small>
                  </details>
                </fieldset>
              </article>
            </div>
            <div class="workshop-main">
              <h3 class="column-heading"><span class="column-step">2</span>Preview &amp; choose</h3>
              <article class="info-card">
                <header class="card-header" id="organizer-preview-name">Select a file</header>
                <div class="organizer-preview">
                  <img id="organizer-image" alt="Selected file preview" hidden />
                  <video id="organizer-video" controls playsinline preload="metadata" hidden aria-label="Selected video preview"></video>
                  <audio id="organizer-audio" controls preload="metadata" hidden aria-label="Selected audio preview"></audio>
                  <p id="organizer-preview-fallback">Choose a file on the left to preview it.</p>
                </div>
                <p id="organizer-preview-info" class="ui-hint"></p>
                <p id="organizer-playback-status" class="ui-hint" role="status"></p>
                <fieldset id="organizer-preview-fields">
                  <div class="ui-toolbar">
                    <button type="button" id="organizer-previous" class="secondary outline">${uiIcon("prev")}Previous <kbd class="ui-kbd">←</kbd></button>
                    <button type="button" id="organizer-restart" class="secondary outline">${uiIcon("restart")}Restart <kbd class="ui-kbd">R</kbd></button>
                    <button type="button" id="organizer-next" class="secondary outline">Next${uiIcon("next")} <kbd class="ui-kbd">→</kbd></button>
                  </div>
                  <label for="organizer-filename">Destination filename</label>
                  <input type="text" id="organizer-filename" autocomplete="off" spellcheck="false" />
                  <small class="ui-hint">Rename when one file is selected. Multiple files keep their original names.</small>
                </fieldset>
                <details class="ui-disclosure">
                  <summary>Keyboard shortcuts</summary>
                  <small class="ui-hint"><kbd>←</kbd>/<kbd>→</kbd> previous/next file · <kbd>R</kbd> replay preview · <kbd>1</kbd>–<kbd>9</kbd> send to numbered project folders · <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Z</kbd> undo last transfer.</small>
                </details>
              </article>
              ${configCard({ title: "Recent transfers (this session)" }, /*html*/ `
                <ol id="organizer-history" class="organizer-history"></ol>
                <small class="ui-hint">Last 10 completed transfers. Use Undo (Ctrl/Cmd+Z) to reverse recent moves or copies in this session.</small>
              `)}
            </div>
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Project destinations</h3>
              <article class="info-card">
                <header class="card-header">Send to a project</header>
                <fieldset id="organizer-destination-fields">
                  <button type="button" id="organizer-destination" class="secondary organizer-wide">📂 Choose destination folder</button>
                  <p id="organizer-destination-path" class="ui-path"></p>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="organizer-destination-up" class="secondary outline">${uiIcon("arrow-up")}Up a folder</button>
                  </div>
                  <button type="button" id="organizer-move-here" class="secondary organizer-wide">Move into this folder</button>
                  <section class="organizer-saved" aria-labelledby="organizer-saved-title">
                    <h4 id="organizer-saved-title" class="ui-section-title">Saved destinations</h4>
                    <div class="ui-toolbar ui-toolbar--compact">
                      <button type="button" id="organizer-saved-add" class="secondary outline">Add folder...</button>
                      <button type="button" id="organizer-saved-current" class="secondary outline">Save this folder</button>
                    </div>
                    <p id="organizer-saved-status" class="ui-hint" role="status"></p>
                    <button type="button" id="organizer-saved-retry" class="secondary outline" hidden>Retry saved folders</button>
                    <div id="organizer-saved-list" class="organizer-destinations" role="group" aria-label="Saved destinations"></div>
                    <small class="ui-hint">Saved folders survive reloads on this browser. Open reconnects or browses; Remove only removes the bookmark. Numbered shortcuts apply to the current subfolders below, not this list.</small>
                  </section>
                  <h4 class="ui-section-title">Projects</h4>
                  <label for="organizer-search">Find a project in this folder</label>
                  <input type="search" id="organizer-search" placeholder="Filter project folders..." />
                  <div id="organizer-destinations" class="organizer-destinations" role="group" aria-label="Project destinations"></div>
                  <label for="organizer-project-name">New project folder</label>
                  <div class="organizer-create">
                    <input type="text" id="organizer-project-name" placeholder="Project name" autocomplete="off" />
                    <button type="button" id="organizer-create-project" class="secondary outline">Create</button>
                  </div>
                  <small class="ui-hint">Click a project name to transfer all selected files. Transfers run one at a time and stop on the first failure or cancellation; remaining files stay selected. Use Open to browse or Save this folder for future visits.</small>
                </fieldset>
              </article>
            </div>
          </div>
        </section>`;

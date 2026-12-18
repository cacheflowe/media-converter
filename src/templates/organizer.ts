// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon } from "../uiKit";
import { configCard } from "./sharedCards";

/**
 * Folder workspace (`src/fileOrganizerWorkflow.ts`, `src/folderWorkspace.ts`):
 * 1 the folder panel, 2 preview + work on it (edit / batch / join), 3 send to a project.
 * The folder panel (#organizer-source-panel) docks into any workspace's
 * [data-folder-panel-slot] while a file from the folder is open (src/folderPanelDock.ts).
 */
export const ORGANIZER_MARKUP = /*html*/ `        <section id="organizer-workspace" style="display: none" aria-labelledby="organizer-title">
          <h2 id="organizer-title">Folder</h2>
          <p class="ui-hint">Preview your files, open them to edit or batch convert, or send them to a project folder.</p>
          <p id="organizer-unsupported" class="ui-callout ui-callout--warn" hidden>
            Folder access requires desktop Chrome or Edge over HTTPS or localhost.
            If folder access is blocked in an embed, open the standalone app instead.
          </p>
          <div class="organizer-feedback">
            <p id="organizer-status" role="status" aria-live="polite">Choose your source and destination folders to get started.</p>
            <button type="button" id="organizer-undo" class="secondary outline ui-btn-sm" disabled>${uiIcon("undo")}Undo <kbd class="ui-kbd">Ctrl+Z</kbd></button>
            <button type="button" id="organizer-cancel" class="secondary outline" hidden>Cancel</button>
          </div>
          <div class="organizer-progress"><progress id="organizer-progress" max="1" hidden aria-label="File transfer progress"></progress></div>
          <div class="workshop-layout organizer-columns">
            <div class="workshop-sidebar">
              <h3 class="column-heading"><span class="column-step">1</span>Folder</h3>
              <div class="folder-panel-slot" data-folder-panel-slot="home">
              <article id="organizer-source-panel" class="info-card folder-panel">
                <header class="card-header folder-panel-header">
                  <span id="organizer-panel-title" class="folder-panel-title">Files</span>
                  <button type="button" id="organizer-panel-toggle" class="secondary outline ui-btn-sm folder-panel-toggle" aria-expanded="true" aria-controls="organizer-source-fields" aria-label="Collapse the folder panel">${uiIcon("prev")}</button>
                </header>
                <fieldset id="organizer-source-fields">
                  <details id="organizer-audio-guide" class="ui-disclosure organizer-audio-guide" hidden open>
                    <summary>How to collect samples</summary>
                    <ol class="ui-hint">
                      <li>Choose a source folder and browse its subfolders. The list shows audio files in the current folder.</li>
                      <li>Select a sound to preview it. Use Previous / Next or the left and right arrow keys to audition others. If auto-play is blocked, press play in the audio player.</li>
                      <li>Choose a destination folder, then click a project folder to send your selection. After a successful copy, the next sample is selected.</li>
                    </ol>
                    <p class="ui-hint">Pick <strong>Copy</strong> under Send to a project to keep originals in the sample pack, or <strong>Move</strong> to take them out.</p>
                  </details>
                  <button type="button" id="organizer-source" class="secondary organizer-wide">📂 Choose source folder</button>
                  <p id="organizer-source-path" class="ui-path"></p>
                  <div id="organizer-source-tree" class="ui-tree-frame organizer-source-tree" hidden></div>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="organizer-refresh" class="secondary outline">${uiIcon("refresh")}Refresh</button>
                  </div>
                  <label id="organizer-autoplay-label" class="ui-switch" hidden>
                    <input type="checkbox" role="switch" id="organizer-autoplay" checked /> Auto-play selected audio
                  </label>
                  <fieldset id="organizer-settings-fields" class="organizer-mode">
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
                  </fieldset>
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
              <article id="folder-actions" class="info-card folder-actions">
                <header class="card-header">Work on it</header>
                <button type="button" id="folder-edit" disabled>Edit</button>
                <div class="ui-toolbar">
                  <button type="button" id="folder-batch" class="secondary" disabled>Batch convert</button>
                  <button type="button" id="folder-join" class="secondary outline" disabled>Join videos</button>
                </div>
                <p id="folder-actions-hint" class="ui-hint">Edit opens the file you're previewing. Select several files to batch convert them, or two or more videos to join them. Double-click a file to edit it straight away.</p>
              </article>
              ${configCard({ title: "Recent transfers (this session)" }, /*html*/ `
                <ol id="organizer-history" class="organizer-history"></ol>
                <small class="ui-hint">Last 10 completed transfers. Use Undo (Ctrl/Cmd+Z) to reverse recent moves or copies in this session.</small>
              `)}
            </div>
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Send to a project</h3>
              <article class="info-card">
                <header class="card-header">Send to a project</header>
                <fieldset id="organizer-transfer-fields" class="organizer-transfer">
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
                  Nothing is overwritten: a file whose name is taken gets a short id added (photo-k3f9x.jpg). Keep this tab open and avoid editing either folder during a move.
                  Canceled or failed moves may leave a destination copy.
                </p>
                <label id="organizer-consent-label" class="organizer-consent">
                  <input type="checkbox" id="organizer-consent" aria-describedby="organizer-safety" />
                  Enable moves: I understand that source deletion is permanent.
                </label>
                </fieldset>
                <fieldset id="organizer-destination-fields">
                  <button type="button" id="organizer-destination" class="secondary organizer-wide">📂 Choose destination folder</button>
                  <div id="organizer-destination-tree" class="ui-tree-frame organizer-destination-tree" hidden></div>
                  <h4 class="ui-section-title">Send to</h4>
                  <p id="organizer-destination-path" class="ui-path"></p>
                  <input type="search" id="organizer-search" placeholder="Filter project folders..." aria-label="Filter project folders" />
                  <div id="organizer-destinations" class="organizer-destinations" role="group" aria-label="Project destinations"></div>
                  <div class="ui-toolbar">
                    <button type="button" id="organizer-move-here">${uiIcon("arrow-right")}<span>Move into this folder</span></button>
                  </div>
                  <p id="organizer-transfer-result" class="ui-callout" role="status" aria-live="polite" hidden></p>
                  <div class="organizer-create">
                    <input type="text" id="organizer-project-name" placeholder="New project folder" aria-label="New project folder name" autocomplete="off" />
                    <button type="button" id="organizer-create-project" class="secondary outline">Create</button>
                  </div>
                  <small class="ui-hint">Pick a folder in the tree, then click a project (or press its number) to send the selected files there.</small>
                  <details id="organizer-saved" class="ui-disclosure organizer-saved">
                    <summary id="organizer-saved-title">Saved folders</summary>
                    <div class="ui-toolbar ui-toolbar--compact">
                      <button type="button" id="organizer-saved-add" class="secondary outline">Add folder...</button>
                      <button type="button" id="organizer-saved-current" class="secondary outline">Save this folder</button>
                    </div>
                    <p id="organizer-saved-status" class="ui-hint" role="status"></p>
                    <button type="button" id="organizer-saved-retry" class="secondary outline" hidden>Retry saved folders</button>
                    <div id="organizer-saved-list" class="organizer-destinations" role="group" aria-label="Saved destinations"></div>
                    <small class="ui-hint">Bookmarks for folders you use often; they survive reloads on this browser. Open browses there; Remove only removes the bookmark.</small>
                  </details>
                </fieldset>
              </article>
            </div>
          </div>
        </section>`;

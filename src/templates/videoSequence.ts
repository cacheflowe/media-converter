// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon, uiNumberField } from "../uiKit";
import { configCard, outputFolderCard, saveTarget } from "./sharedCards";

/** Join videos workspace (`src/videoSequenceWorkflow.ts`). */
export const VIDEO_SEQUENCE_MARKUP = /*html*/ `        <div id="video-sequence-workspace" style="display: none">
          <div class="workshop-layout">
            <div class="workshop-sidebar">
              <h3 class="column-heading"><span class="column-step">1</span>Clip sequence</h3>
              <article class="info-card">
                <header class="card-header">Join video clips</header>
                <fieldset id="sequence-queue-fields">
                  <div class="batch-mode-toggle ui-segmented" role="group" aria-label="Video processing mode">
                    <button type="button" id="sequence-batch" class="ui-segmented-item" aria-pressed="false">Batch</button>
                    <button type="button" id="sequence-mode-join" class="ui-segmented-item" aria-pressed="true">Join</button>
                  </div>
                  <p id="sequence-summary">Add clips to get started.</p>
                  <div class="ui-toolbar">
                    <button type="button" id="sequence-add" class="outline">Add clips</button>
                  </div>
                  <input type="file" id="sequence-files" accept="video/*,.mp4,.mov,.webm,.mkv,.avi" multiple hidden />
                  <ol id="sequence-list" class="sequence-list" aria-label="Video clip order"></ol>
                </fieldset>
                <small class="ui-hint">Use Move up / Move down to set the order. Simple cuts only; no transitions or overlapping tracks. Switching to Batch uses full files and clears clip trims.</small>
              </article>
              <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
              <div class="folder-panel-slot" data-folder-panel-slot></div>
            </div>
            <div class="workshop-main settings-stack">
              <h3 class="column-heading"><span class="column-step">2</span>Trim &amp; output</h3>
              <article class="info-card">
                <header class="card-header">Selected clip</header>
                <p id="sequence-clip-name">Select a clip to preview and trim.</p>
                <video id="sequence-preview" controls playsinline preload="metadata" hidden></video>
                <p id="sequence-preview-status" class="sequence-error" role="status" hidden></p>
                <fieldset id="sequence-clip-fields">
                  <div id="sequence-timeline"></div>
                  <div class="grid">
                    ${uiNumberField({ id: "sequence-start", label: "Trim start", unit: "s", min: 0, step: "any" })}
                    ${uiNumberField({ id: "sequence-end", label: "Trim end", unit: "s", min: 0, step: "any" })}
                  </div>
                  <div class="ui-toolbar">
                    <button type="button" id="sequence-set-start" class="outline secondary">${uiIcon("mark-in")}Start at playhead</button>
                    <button type="button" id="sequence-set-end" class="outline secondary">${uiIcon("mark-out")}End at playhead</button>
                    <button type="button" id="sequence-play" class="outline">Preview trim</button>
                  </div>
                </fieldset>
              </article>
              ${configCard({ title: "Output settings", open: true }, /*html*/ `
                <fieldset id="sequence-settings">
                  <div class="grid">
                    <label>Format
                      <select id="sequence-format"><option value="mp4">MP4 (.mp4)</option><option value="webm">WebM (.webm)</option></select>
                    </label>
                    <label>Video codec
                      <select id="sequence-codec"><option value="avc">H.264 / AVC</option><option value="hevc">H.265 / HEVC</option></select>
                    </label>
                  </div>
                  <label>Output size
                    <select id="sequence-size">
                      <option value="first">Match first clip</option>
                      <option value="1920x1080">Landscape 1920 x 1080</option>
                      <option value="1280x720">Landscape 1280 x 720</option>
                      <option value="1080x1920">Portrait 1080 x 1920</option>
                      <option value="1080x1080">Square 1080 x 1080</option>
                    </select>
                  </label>
                  <small id="sequence-dimensions" class="ui-hint"></small>
                  <div class="grid">
                    <label>Frame rate
                      <select id="sequence-fps"><option value="24">24 fps</option><option value="30" selected>30 fps</option><option value="60">60 fps</option></select>
                    </label>
                    <label>Quality
                      <select id="sequence-quality">
                        <option value="1">Very low</option><option value="2">Low</option><option value="3" selected>Medium</option>
                        <option value="4">High</option><option value="5">Very high</option>
                      </select>
                    </label>
                  </div>
                  <label><input type="checkbox" id="sequence-audio" checked /> Keep clip audio</label>
                  <small class="ui-hint">Audio is normalized to stereo 48 kHz, 128 kbps AAC (MP4) or Opus (WebM). Silent clips stay silent. Video is re-encoded; audio preparation and the output use memory.</small>
                </fieldset>
              `)}
            </div>
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Joined video</h3>
              ${outputFolderCard("sequence")}
              <div class="output-actions">
                <button type="button" id="sequence-export" class="contrast">Join &amp; export video</button>
                <button type="button" id="sequence-cancel" class="outline secondary" hidden>Cancel</button>
              </div>
              <progress id="sequence-progress" max="1" hidden></progress>
              <p id="sequence-status" role="status" aria-live="polite"></p>
              <article class="info-card" id="sequence-result" hidden>
                <header class="card-header">Processed video</header>
                <video id="sequence-output" controls playsinline preload="metadata"></video>
                <p id="sequence-result-info"></p>
                <a id="sequence-download" role="button" download>Download joined video ${saveTarget}</a>
                <button type="button" id="sequence-edit" class="outline">Edit joined video</button>
              </article>
            </div>
          </div>
        </div>`;

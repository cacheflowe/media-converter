// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiRangeField, uiNumberField, uiSwitch } from "../uiKit";
import { configCard, consoleCard, privacyNotice, upscaleCard, bgRemoveCard, enhanceVoiceCard, outputFolderCard } from "./sharedCards";

/** Video batch workspace (`src/videoBatchWorkflow.ts`). */
export const VIDEO_BATCH_MARKUP = /*html*/ `        <div id="video-batch-workspace" style="display: none">
          <div class="workshop-layout">
            <!-- Column 1: input previews -->
            <div class="workshop-sidebar">
              <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
              <article class="info-card">
                <header class="card-header">
                  Batch Input (<span id="vbatch-input-count">0</span>)
                </header>
                <div class="batch-mode-toggle ui-segmented" role="group" aria-label="Video processing mode">
                  <button type="button" class="ui-segmented-item" id="vbatch-mode-batch" aria-pressed="true">Batch</button>
                  <button type="button" class="ui-segmented-item" id="vbatch-join" aria-pressed="false">Join</button>
                </div>
                <small class="ui-hint">Batch converts each video separately. Join combines trimmed clips into one video.</small>
                <div id="vbatch-thumbs" class="batch-thumbs"></div>
                <small style="display: block; margin-top: 0.75rem; color: var(--pico-muted-color)">
                  Total input size: <strong id="vbatch-total-size">-</strong>
                </small>
                ${privacyNotice("vbatch")}
              </article>
              <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
              <div class="folder-panel-slot" data-folder-panel-slot></div>
            </div>
            <!-- Column 2: shared settings applied to every video -->
            <div class="workshop-main settings-stack">
              <h3 class="column-heading"><span class="column-step">2</span>Conversion Settings</h3>
              ${configCard({ id: "panel-vbatch-codec", title: "💿 Output Format & Codec", open: true }, /*html*/ `
                <div class="grid" style="margin-bottom: 0">
                  <div>
                    <label for="vbatch-out-format">Output Format</label>
                    <select id="vbatch-out-format">
                      <option value="mp4" selected>MP4 (.mp4)</option>
                      <option value="webm">WebM (.webm)</option>
                    </select>
                  </div>
                  <div>
                    <label for="vbatch-out-codec">Video Codec</label>
                    <select id="vbatch-out-codec">
                      <option value="avc" selected>H.264 / AVC (High compatibility)</option>
                      <option value="hevc">H.265 / HEVC (High compression)</option>
                    </select>
                  </div>
                </div>
              `)}

              ${configCard({ id: "panel-vbatch-compress", title: "🗜️ Compression & Audio", open: true }, /*html*/ `
                ${uiRangeField({ id: "vbatch-quality", label: "Video quality", min: 1, max: 5, step: 1, value: 3, readoutId: "vbatch-quality-val", readout: "Medium", readoutClass: "time-val-primary", after: '<span id="vbatch-quality-rate" class="quality-rate">~3.5 Mbps</span>', scale: ["Smaller file", "Better quality"] })}
                <fieldset style="margin-top: 1rem; margin-bottom: 0">
                  <label for="vbatch-mute">
                    <input type="checkbox" id="vbatch-mute" />
                    🔇 Remove audio track
                  </label>
                </fieldset>
              `)}

              ${configCard({ id: "panel-vbatch-resize", title: "📐 Resize", open: true }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "vbatch-enable-resize", label: "Resize (applied to all)" })}
                <div id="vbatch-resize-controls" class="ui-switch-body">
                  <div class="grid" style="margin-bottom: 0">
                    <div>
                      <label for="vbatch-maxdim-preset">Max Dimension Preset</label>
                      <select id="vbatch-maxdim-preset">
                        <option value="" selected>Choose a preset…</option>
                        <option value="480">480 px</option>
                        <option value="720">720 px</option>
                        <option value="1080">1080 px</option>
                        <option value="1280">1280 px</option>
                        <option value="1920">1920 px</option>
                      </select>
                    </div>
                    <div>
                      ${uiNumberField({ id: "vbatch-maxdim", label: "Max dimension", unit: "px", min: 1, placeholder: "e.g. 1080" })}
                    </div>
                  </div>
                  <small style="display: block; color: var(--pico-muted-color); margin-top: 0.5rem; font-size: 0.75rem">
                    💡 Caps the longest side (downscale only — never enlarged; aspect ratio preserved).
                  </small>
                </div>
                </div>
              `)}

              ${upscaleCard("vbatch", {
                defaultModel: "fast",
                hint: "Every frame of every video is upscaled 2× locally on your GPU, before the resize above. Expect this to run well below real time.",
              })}

              ${bgRemoveCard("vbatch", "video")}

              ${enhanceVoiceCard("vbatch")}
            </div>

            <!-- Column 3: actions, results queue, and logs -->
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Output</h3>
              ${outputFolderCard("vbatch")}
              <div class="output-actions">
                <button type="button" id="vbatch-process-btn" class="contrast">🎬 Process All Videos</button>
                <button type="button" id="vbatch-download-all" class="secondary" style="display: none">
                  ⬇️ Download All (.zip)
                </button>
              </div>

              <article class="info-card">
                <header class="card-header">
                  Batch Queue (<span id="vbatch-count">0</span>)
                </header>
                <div id="vbatch-queue"></div>
              </article>

              ${consoleCard("clear-console-btn-vbatch", "log-console-vbatch")}
            </div>
          </div>
        </div>`;

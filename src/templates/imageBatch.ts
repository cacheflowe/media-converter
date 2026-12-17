// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiRangeField, uiNumberField, uiSwitch } from "../uiKit";
import { configCard, consoleCard, privacyNotice, upscaleCard, bgRemoveCard, outputFolderCard } from "./sharedCards";

/** Image batch workspace (`src/imageBatchWorkflow.ts`). */
export const IMAGE_BATCH_MARKUP = /*html*/ `        <div id="batch-workspace" style="display: none">
          <div class="workshop-layout">
            <!-- Column 1: input previews -->
            <div class="workshop-sidebar">
              <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
              <article class="info-card">
                <header class="card-header">
                  Batch Input (<span id="batch-input-count">0</span>)
                </header>
                <div id="batch-thumbs" class="batch-thumbs"></div>
                <small style="display: block; margin-top: 0.75rem; color: var(--pico-muted-color)">
                  Total input size: <strong id="batch-total-size">-</strong>
                </small>
                ${privacyNotice("batch", false)}
              </article>
              <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
              <div class="folder-panel-slot" data-folder-panel-slot></div>
            </div>
            <!-- Column 2: shared settings applied to every image -->
            <div class="workshop-main">
              <h3 class="column-heading"><span class="column-step">2</span>Conversion Settings</h3>
              ${configCard({ id: "panel-batch-format", title: "💾 Output Format & Quality", open: true }, /*html*/ `
                <div class="grid" style="margin-bottom: 0.5rem">
                  <div>
                    <label for="batch-out-format">Output Format</label>
                    <select id="batch-out-format">
                      <option value="image/jpeg" selected>JPEG (.jpg)</option>
                      <option value="image/png">PNG (.png, lossless)</option>
                      <option value="image/webp">WebP (.webp)</option>
                      <option value="image/avif">AVIF (.avif)</option>
                    </select>
                  </div>
                  <div>
                    ${uiRangeField({ id: "batch-quality", label: "Quality", min: 0.1, max: 1, step: 0.01, value: 0.86, readoutId: "batch-quality-label", readout: "0.86", scale: ["Smaller", "Better"] })}
                  </div>
                </div>
              `)}

              ${configCard({ id: "panel-batch-resize", title: "📐 Resize", open: true }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "batch-enable-resize", label: "Resize (applied to all)" })}
                <div id="batch-resize-controls" class="ui-switch-body">
                  <div class="grid" style="margin-bottom: 0">
                    <div>
                      <label for="batch-maxdim-preset">Max Dimension Preset</label>
                      <select id="batch-maxdim-preset">
                        <option value="" selected>Choose a preset…</option>
                        <option value="512">512 px</option>
                        <option value="1024">1024 px</option>
                        <option value="1280">1280 px</option>
                        <option value="1920">1920 px</option>
                        <option value="2560">2560 px</option>
                        <option value="3840">3840 px</option>
                      </select>
                    </div>
                    <div>
                      ${uiNumberField({ id: "batch-maxdim", label: "Max dimension", unit: "px", min: 1, placeholder: "e.g. 1920" })}
                    </div>
                  </div>
                  <small style="display: block; color: var(--pico-muted-color); margin-top: 0.5rem; font-size: 0.75rem">
                    💡 Caps the longest side to this value (downscale only — never enlarged; aspect ratio preserved).
                    Pick a preset or type an exact size.
                  </small>
                </div>
                </div>
              `)}

              ${upscaleCard("batch", { hint: "Every image is upscaled 2× locally (on your GPU when available), before the resize above. The model downloads once and is cached." })}

              ${bgRemoveCard("batch", "image")}

            </div>

            <!-- Column 3: actions, results queue, and logs -->
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Output</h3>
              ${outputFolderCard("batch")}
              <div class="output-actions">
                <button type="button" id="batch-process-btn" class="contrast">🖼️ Process All Images</button>
                <button type="button" id="batch-download-all" class="secondary" style="display: none">
                  ⬇️ Download All (.zip)
                </button>
              </div>

              <article class="info-card">
                <header class="card-header">
                  Batch Queue (<span id="batch-count">0</span>)
                </header>
                <div id="batch-queue"></div>
              </article>

              ${consoleCard("clear-console-btn-batch", "log-console-batch")}
            </div>
          </div>
        </div>`;

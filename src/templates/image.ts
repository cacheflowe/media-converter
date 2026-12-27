// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon, uiRangeField, uiSwitch } from "../uiKit";
import { configCard, consoleCard, socialFormatCard, privacyNotice, upscaleCard, bgRemoveCard, outputFolderCard, saveTarget } from "./sharedCards";

/** Single-image workspace (`src/imageWorkflow.ts`). */
export const IMAGE_MARKUP = /*html*/ `        <div id="image-workspace" class="workshop-layout" style="display: none">
          <!-- Column 1: input / info -->
          <div class="workshop-sidebar">
            <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
            <article class="info-card">
              <header class="card-header">
                Image Preview & Blur Paint Mask
              </header>
              <div class="image-canvas-stage" id="image-canvas-stage">
                <canvas id="image-preview-canvas"></canvas>
                <canvas id="image-mask-canvas"></canvas>
              </div>
              <div class="canvas-tool-picker">
                <span class="ui-field-label" id="img-canvas-tool-label">Canvas Tool</span>
                <div class="ui-segmented" role="radiogroup" aria-labelledby="img-canvas-tool-label">
                  <label class="ui-segmented-item">
                    <input type="radio" name="img-canvas-tool" value="crop" id="img-tool-crop" checked />
                    <span>${uiIcon("crop")}Crop</span>
                  </label>
                  <label class="ui-segmented-item">
                    <input type="radio" name="img-canvas-tool" value="paint" id="img-tool-paint" />
                    <span>${uiIcon("redact")}Redaction</span>
                  </label>
                  <label class="ui-segmented-item">
                    <input type="radio" name="img-canvas-tool" value="text" id="img-tool-text" disabled />
                    <span>${uiIcon("text-scan")}Text</span>
                  </label>
                </div>
              </div>
              <small class="ui-hint player-caption">
                Enable Crop or Redaction to activate a tool. Drag crop corners directly on the preview, or paint
                redactions over sensitive areas. After Extract Text, the Text tool selects lines to copy.
              </small>
            </article>

            ${configCard({ id: "panel-img-ocr", icon: "text-scan", title: "Extract Text (OCR)" }, /*html*/ `
            <p class="ui-hint">
              Reads the text in the image, such as a screenshot, so you can copy all of it or just the lines you pick.
              Runs in your browser with PaddleOCR; the models (about 12.5 MB) download once and are cached. Best with
              English text.
            </p>
            <div class="ui-toolbar ui-toolbar--compact">
              <button type="button" id="img-ocr-run" class="secondary">${uiIcon("text-scan")}Read text</button>
            </div>
            <progress id="img-ocr-progress" max="1" hidden></progress>
            <p id="img-ocr-status" class="ui-hint" aria-live="polite"></p>
            <div id="img-ocr-results" class="ui-stack" hidden>
              <div class="ui-toolbar ui-toolbar--compact">
                <button type="button" id="img-ocr-select-all" class="secondary outline ui-btn-sm">Select all</button>
                <button type="button" id="img-ocr-select-none" class="secondary outline ui-btn-sm">Select none</button>
              </div>
              <label for="img-ocr-text" id="img-ocr-text-label" class="ui-field-label">All text</label>
              <textarea id="img-ocr-text" class="ocr-text" rows="6" readonly spellcheck="false"></textarea>
              <div class="ui-toolbar ui-toolbar--compact">
                <button type="button" id="img-ocr-copy">${uiIcon("copy")}Copy</button>
                <button type="button" id="img-ocr-download" class="secondary outline">Download .txt</button>
              </div>
            </div>
            `)}

            <article class="info-card">
              <header class="card-header">
                Image Attributes
              </header>
              <div class="meta-grid">
                <div class="meta-item">
                  <span class="meta-label">File Name</span>
                  <span id="img-meta-name" class="meta-file-name">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">File Size</span>
                  <span id="img-meta-size">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Original Size</span>
                  <span id="img-meta-resolution">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Aspect Ratio</span>
                  <span id="img-meta-aspect">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Detected Type</span>
                  <span id="img-meta-type">-</span>
                </div>
              </div>
              ${privacyNotice("img", false)}
            </article>
            <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
            <div class="folder-panel-slot" data-folder-panel-slot></div>
          </div>
          <!-- Column 2: image settings -->
          <div class="workshop-main">
            <h3 class="column-heading"><span class="column-step">2</span>Edit & Configure</h3>
            <form id="image-form" class="settings-stack">
              ${configCard({ id: "panel-img-rotation", icon: "rotate", title: "Rotate Image" }, /*html*/ `
                <label for="img-rotation">Rotation clockwise</label>
                <select id="img-rotation">
                  <option value="0" selected>None</option>
                  <option value="90" data-marks-on>90°</option>
                  <option value="180" data-marks-on>180°</option>
                  <option value="270" data-marks-on>270°</option>
                </select>
                <small>Rotation happens before crop and resize. Quarter turns swap the output width and height.</small>
              `)}
              ${configCard({ id: "panel-img-crop", icon: "crop", title: "Crop Region" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "img-enable-crop", label: "Crop the image", checked: true })}
                  <div class="ui-switch-body">
                <div class="grid">
                  <div>
                    <label for="img-crop-x">X</label>
                    <input type="number" id="img-crop-x" min="0" value="0" />
                  </div>
                  <div>
                    <label for="img-crop-y">Y</label>
                    <input type="number" id="img-crop-y" min="0" value="0" />
                  </div>
                </div>
                <div class="grid">
                  <div>
                    <label for="img-crop-width">Crop Width</label>
                    <input type="number" id="img-crop-width" min="1" value="1" />
                  </div>
                  <div>
                    <label for="img-crop-height">Crop Height</label>
                    <input type="number" id="img-crop-height" min="1" value="1" />
                  </div>
                </div>
                <div class="grid">
                  <button type="button" id="img-crop-full" class="secondary">Use Full Image</button>
                  <button type="button" id="img-crop-square" class="secondary">Centered Square</button>
                </div>
                  </div>
                </div>
              `)}

              ${socialFormatCard("img")}

              ${upscaleCard("img", { hint: "Runs locally in your browser. The model downloads once on first use and is cached." })}

              ${bgRemoveCard("img", "image")}

              ${configCard({ id: "panel-img-resize", icon: "resize", title: "Output Resize" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "img-enable-resize", label: "Resize the output" })}
                  <div class="ui-switch-body">
                <div class="grid">
                  <div>
                    <label for="img-out-width">Output Width</label>
                    <input type="number" id="img-out-width" min="1" value="1" />
                  </div>
                  <div>
                    <label for="img-out-height">Output Height</label>
                    <input type="number" id="img-out-height" min="1" value="1" />
                  </div>
                </div>
                <div class="grid">
                  <div>
                    <label for="img-scale-preset">Scale Preset</label>
                    <select id="img-scale-preset">
                      <option value="" selected>Select scale...</option>
                      <option value="0.25">25% (0.25x)</option>
                      <option value="0.5">50% (0.5x)</option>
                      <option value="0.75">75% (0.75x)</option>
                      <option value="1">100% (1x)</option>
                      <option value="1.25">125% (1.25x)</option>
                      <option value="1.5">150% (1.5x)</option>
                      <option value="2">200% (2x)</option>
                      <option value="3">300% (3x)</option>
                      <option value="4">400% (4x)</option>
                    </select>
                  </div>
                  <div>
                    <label for="img-maxdim-preset">Max Dimension Preset</label>
                    <select id="img-maxdim-preset">
                      <option value="" selected>Fit longest side to...</option>
                      <option value="256">256 px (2^8)</option>
                      <option value="512">512 px (2^9)</option>
                      <option value="720">720 px</option>
                      <option value="1024">1024 px (2^10)</option>
                      <option value="1080">1080 px</option>
                      <option value="1280">1280 px</option>
                      <option value="1920">1920 px</option>
                      <option value="2048">2048 px (2^11)</option>
                      <option value="2560">2560 px</option>
                      <option value="3840">3840 px</option>
                      <option value="4096">4096 px (2^12)</option>
                    </select>
                  </div>
                </div>
                <fieldset>
                  <label for="img-lock-aspect">
                    <input type="checkbox" id="img-lock-aspect" checked />
                    Lock Aspect Ratio
                  </label>
                </fieldset>
                  </div>
                </div>
                <small class="ui-hint" id="img-resize-status"></small>
              `)}

              ${configCard({ id: "panel-img-redact", icon: "redact", title: "Redaction Brush" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "img-enable-blur", label: "Paint redactions (blur, pixelate or black out)", checked: true })}
                  <div class="ui-switch-body">
                <div class="grid">
                  <div>
                    <label for="img-redaction-mode">Redaction Effect</label>
                    <select id="img-redaction-mode">
                      <option value="blur" selected>Blur</option>
                      <option value="pixelate">Pixelate</option>
                      <option value="black">Solid Black</option>
                    </select>
                  </div>
                  <div>
                    ${uiRangeField({ id: "img-brush-size", label: "Brush size", min: 8, max: 180, step: 1, value: 40, format: "{v} px" })}
                  </div>
                  <div>
                    ${uiRangeField({ id: "img-blur-strength", label: "Effect strength", min: 2, max: 100, step: 0.25, value: 4, format: "{v}" })}
                  </div>
                </div>
                <div class="grid">
                  <label for="img-erase-mode" class="grid-cell-center">
                    <input type="checkbox" id="img-erase-mode" />
                    Erase Mask Mode
                  </label>
                  <button type="button" id="img-clear-mask" class="secondary">Clear Blur Mask</button>
                </div>
                  </div>
                </div>
              `)}

              ${configCard({ id: "panel-img-format", icon: "format", title: "Format & Compression" }, /*html*/ `
                  <div class="grid">
                  <div>
                    <label for="img-out-format">Output Format</label>
                    <select id="img-out-format">
                      <option value="image/jpeg" selected>JPEG (.jpg)</option>
                      <option value="image/png">PNG (.png, lossless)</option>
                      <option value="image/webp">WebP (.webp)</option>
                      <option value="image/avif">AVIF (.avif)</option>
                    </select>
                  </div>
                  <div>
                    ${uiRangeField({ id: "img-quality", label: "Quality", min: 0.1, max: 1, step: 0.01, value: 0.86, readoutId: "img-quality-label", readout: "0.86", scale: ["Smaller", "Better"] })}
                  </div>
                </div>
              `)}

              ${configCard({ id: "panel-img-base64", icon: "code", title: "Lightweight Base64 PNG" }, /*html*/ `
                  <p class="ui-hint">
                    Quantizes the current crop/redaction/resize result to an indexed-color PNG and copies
                    the base64 data URI to your clipboard — paste it directly into markdown
                    (<code>![](data:image/png;base64,...)</code>) or an &lt;img src&gt; attribute.
                  </p>
                  <div class="grid">
                  <div>
                    <label for="img-base64-colors">Palette Size (quantization)</label>
                    <select id="img-base64-colors">
                      <option value="4">4 colors (2-bit, tiniest)</option>
                      <option value="8">8 colors</option>
                      <option value="16">16 colors (4-bit)</option>
                      <option value="32">32 colors</option>
                      <option value="64" selected>64 colors (default)</option>
                      <option value="128">128 colors</option>
                      <option value="256">256 colors (8-bit, best quality)</option>
                    </select>
                  </div>
                </div>

                  <button type="button" id="image-copy-base64-btn" class="secondary ui-btn-block">
                    ${uiIcon("copy")}Convert & Copy to Clipboard
                  </button>
                  <small id="image-copy-base64-status" class="ui-hint"></small>

                  <div id="image-base64-preview-wrap" class="result-block" style="display: none">
                    <img
                      id="image-base64-preview"
                      alt="Quantized PNG preview"
                      class="base64-preview ui-checkerboard"
                    />
                    <label for="image-base64-output" class="ui-field-label">Base64 data URI</label>
                    <textarea
                      id="image-base64-output"
                      readonly
                      rows="4"
                    class="code-output"
                    ></textarea>
                  </div>
              `)}

            </form>
          </div>
          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
            ${outputFolderCard("img")}
            <div class="output-actions">
              <button type="submit" form="image-form" id="image-process-btn" class="contrast">
                ${uiIcon("zap")}Process & Export Image
              </button>
            </div>

            <div id="image-extra-exports" class="export-stack settings-stack"></div>

            <div id="image-output-placeholder" class="output-shell">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="40"
                height="40"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                stroke-width="1.3"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
                />
              </svg>
              <p>Your processed image will appear here</p>
            </div>

            <section id="image-result-section" class="output-section" style="display: none">
        <!-- Processed image shown first; the original already lives in the input column -->
        <article class="result-card">
          <header class="card-header success">Processed Image</header>
          <img id="image-output-preview" class="ui-checkerboard media-player" alt="Processed image" />
        </article>

        <ins class="success-note">
          <h3>${uiIcon("check")}Image ready</h3>
          <p>
            Your image was cropped, redacted, scaled, and re-encoded directly in browser memory.
          </p>
          <div class="ui-cluster">
            <a href="#" id="image-download-anchor" download="processed-image.jpg" role="button" class="ui-btn-lg">
              ${uiIcon("download")}Download Processed Image ${saveTarget}
            </a>
            <span id="image-output-size-tag" class="output-size">-</span>
          </div>
        </ins>
      </section>

            ${consoleCard("clear-console-btn-img", "log-console-img")}
          </div>
        </div>`;

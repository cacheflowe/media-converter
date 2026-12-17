// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiSwitch } from "../uiKit";
import { configCard, consoleCard, enhanceVoiceCard, transcriptExportCard, privacyNotice, outputFolderCard } from "./sharedCards";

/** Single-audio workspace (`src/audioWorkflow.ts`). */
export const AUDIO_MARKUP = /*html*/ `        <div id="audio-workspace" class="workshop-layout" style="display: none">
          <!-- Column 1: input / info -->
          <div class="workshop-sidebar">
            <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
            <article class="info-card">
              <header class="card-header">
                Original Audio Player
              </header>
              <audio id="audio-preview" controls style="width: 100%; display: block"></audio>
              <canvas id="audio-waveform" class="audio-waveform"></canvas>
              <small style="display: block; text-align: center; margin-top: 0.5rem; color: var(--pico-muted-color)">
                💡 Play to preview, click the waveform to seek; enable trimming below to clip a time range.
              </small>
            </article>

            <article class="info-card">
              <header class="card-header">
                Audio Attributes
              </header>
              <div class="meta-grid">
                <div class="meta-item">
                  <span class="meta-label">File Name</span>
                  <span id="audio-meta-name" style="word-break: break-all; font-weight: 500">-</span>
                </div>
                <div class="meta-item"><span class="meta-label">File Size</span><span id="audio-meta-size">-</span></div>
                <div class="meta-item"><span class="meta-label">Duration</span><span id="audio-meta-duration">-</span></div>
                <div class="meta-item"><span class="meta-label">Codec</span><span id="audio-meta-codec">-</span></div>
                <div class="meta-item">
                  <span class="meta-label">Sample Rate</span><span id="audio-meta-samplerate">-</span>
                </div>
                <div class="meta-item"><span class="meta-label">Channels</span><span id="audio-meta-channels">-</span></div>
                <div class="meta-item"><span class="meta-label">Bitrate</span><span id="audio-meta-bitrate">-</span></div>
              </div>
              ${privacyNotice("audio")}
            </article>
            <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
            <div class="folder-panel-slot" data-folder-panel-slot></div>
          </div>

          <!-- Column 2: audio settings -->
          <div class="workshop-main">
            <h3 class="column-heading"><span class="column-step">2</span>Edit & Configure</h3>
            <form id="audio-form" class="settings-stack" style="margin-bottom: 0">
              ${configCard({ id: "panel-audio-trim", title: "✂️ Time Crop & Trim" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "audio-enable-trim", label: "Trim" })}
                <div id="audio-trim-controls" class="ui-switch-body">
                  <div id="audio-trim-timeline" class="ui-stack"></div>
                  <small class="ui-hint">
                    Drag the handles or the highlighted range; press the waveform to scrub. Hold <kbd>Shift</kbd> for
                    fine control. Type exact times in Start / End.
                  </small>
                </div>
                </div>
              `)}

              ${enhanceVoiceCard("audio")}

              ${configCard({ id: "panel-audio-output", title: "🎧 Output Format & Encoding" }, /*html*/ `
                <div class="grid" style="margin-bottom: 0.5rem">
                  <div>
                    <label for="audio-out-format">Output Format</label>
                    <select id="audio-out-format" name="audio-out-format">
                      <option value="mp3" selected>MP3 (.mp3)</option>
                      <option value="m4a">M4A / AAC (.m4a)</option>
                      <option value="opus">Opus (.ogg)</option>
                      <option value="wav">WAV (.wav, lossless)</option>
                      <option value="flac">FLAC (.flac, lossless)</option>
                    </select>
                  </div>
                  <div>
                    <label for="audio-out-bitrate">Bitrate</label>
                    <select id="audio-out-bitrate" name="audio-out-bitrate">
                      <option value="96000">96 kbps</option>
                      <option value="128000">128 kbps</option>
                      <option value="192000" selected>192 kbps</option>
                      <option value="256000">256 kbps</option>
                      <option value="320000">320 kbps</option>
                    </select>
                  </div>
                </div>
                <div class="grid" style="margin-bottom: 0">
                  <div>
                    <label for="audio-out-samplerate">Sample Rate</label>
                    <select id="audio-out-samplerate" name="audio-out-samplerate">
                      <option value="0" selected>Original</option>
                      <option value="48000">48,000 Hz</option>
                      <option value="44100">44,100 Hz</option>
                      <option value="32000">32,000 Hz</option>
                      <option value="22050">22,050 Hz</option>
                    </select>
                  </div>
                  <div>
                    <label for="audio-out-channels">Channels</label>
                    <select id="audio-out-channels" name="audio-out-channels">
                      <option value="0" selected>Original</option>
                      <option value="1">1 (Mono)</option>
                      <option value="2">2 (Stereo)</option>
                    </select>
                  </div>
                </div>
              `)}
            </form>
          </div>

          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
            ${outputFolderCard("audio")}
            <div class="output-actions">
              <button type="submit" form="audio-form" id="audio-process-btn" class="contrast">🎵 Convert & Process Audio</button>
              <button type="button" id="audio-cancel-btn" class="secondary" style="display: none">🛑 Cancel Conversion</button>
              <div class="size-estimate">
                Estimated output: <strong id="audio-size-estimate">—</strong>
                <small style="display: block; color: var(--pico-muted-color); margin-top: 0.15rem">
                  Rough estimate (bitrate × duration; trim-aware).
                </small>
              </div>
            </div>

            <div class="export-stack settings-stack">
              <h4 class="settings-group-heading export-group-heading">Additional exports</h4>
              ${transcriptExportCard("audio")}
            </div>

            <div id="audio-output-placeholder" class="output-shell">
              <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.3">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.163zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.467l2.31-.66A2.25 2.25 0 009 15.553z" />
              </svg>
              <p>Your processed audio will appear here</p>
            </div>

            <section id="audio-progress-section" style="display: none">
              <article>
                <h4 style="margin-bottom: 0.5rem; display: flex; justify-content: space-between">
                  <span id="audio-progress-title">🎵 Processing audio...</span>
                  <strong id="audio-progress-pct">0%</strong>
                </h4>
                <progress id="audio-progress" value="0" max="100"></progress>
              </article>
            </section>

            <section id="audio-result-section" style="display: none">
              <article class="result-card">
                <header class="card-header success">Processed Audio</header>
                <audio id="audio-output-preview" controls style="width: 100%; display: block"></audio>
              </article>
              <ins class="success-note">
                <h3>🎉 Audio Ready</h3>
                <p style="margin-bottom: 1rem; font-size: 0.95rem">
                  Processed directly in your browser. No server uploads occurred.
                </p>
                <a href="#" id="audio-download-anchor" download="audio_web_export.mp3" class="button download-btn">
                  Download Processed Audio
                </a>
                <span id="audio-output-size-tag" class="output-size">-</span>
              </ins>
            </section>

            ${consoleCard("clear-console-btn-audio", "log-console-audio")}
          </div>
        </div>`;

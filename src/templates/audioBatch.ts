// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon } from "../uiKit";
import { configCard, consoleCard, privacyNotice, enhanceVoiceCard, outputFolderCard } from "./sharedCards";

/** Audio batch workspace (`src/audioBatchWorkflow.ts`). */
export const AUDIO_BATCH_MARKUP = /*html*/ `        <div id="audio-batch-workspace" style="display: none">
          <div class="workshop-layout">
            <!-- Column 1: input list -->
            <div class="workshop-sidebar">
              <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
              <article class="info-card">
                <header class="card-header">
                  Batch Input (<span id="abatch-input-count">0</span>)
                </header>
                <div id="abatch-thumbs" class="ui-list ui-list--compact batch-audio-list"></div>
                <small class="ui-hint">
                  Total input size: <strong id="abatch-total-size">-</strong> ·
                  Total length: <strong id="abatch-total-duration">-</strong>
                </small>
                ${privacyNotice("abatch")}
              </article>
              <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
              <div class="folder-panel-slot" data-folder-panel-slot></div>
            </div>
            <!-- Column 2: shared settings applied to every file -->
            <div class="workshop-main settings-stack">
              <h3 class="column-heading"><span class="column-step">2</span>Conversion Settings</h3>
              ${configCard({ id: "panel-abatch-output", icon: "audio", title: "Output Format & Encoding", open: true }, /*html*/ `
                <div class="grid">
                  <div>
                    <label for="abatch-out-format">Output Format</label>
                    <select id="abatch-out-format">
                      <option value="mp3" selected>MP3 (.mp3)</option>
                      <option value="m4a">M4A / AAC (.m4a)</option>
                      <option value="opus">Opus (.ogg)</option>
                      <option value="wav">WAV (.wav, lossless)</option>
                      <option value="flac">FLAC (.flac, lossless)</option>
                    </select>
                  </div>
                  <div id="abatch-bitrate-wrap">
                    <label for="abatch-out-bitrate">Bitrate</label>
                    <select id="abatch-out-bitrate">
                      <option value="96000">96 kbps</option>
                      <option value="128000">128 kbps</option>
                      <option value="192000" selected>192 kbps</option>
                      <option value="256000">256 kbps</option>
                      <option value="320000">320 kbps</option>
                    </select>
                  </div>
                </div>
                <div class="grid">
                  <div>
                    <label for="abatch-out-samplerate">Sample Rate</label>
                    <select id="abatch-out-samplerate">
                      <option value="0" selected>Original</option>
                      <option value="48000">48,000 Hz</option>
                      <option value="44100">44,100 Hz</option>
                      <option value="32000">32,000 Hz</option>
                      <option value="22050">22,050 Hz</option>
                    </select>
                  </div>
                  <div>
                    <label for="abatch-out-channels">Channels</label>
                    <select id="abatch-out-channels">
                      <option value="0" selected>Original</option>
                      <option value="1">1 (Mono)</option>
                      <option value="2">2 (Stereo)</option>
                    </select>
                  </div>
                </div>
                <small class="ui-hint">Every file is converted with these settings. Lossless formats ignore the bitrate.</small>
              `)}

              ${enhanceVoiceCard("abatch")}
            </div>

            <!-- Column 3: actions, results queue, and logs -->
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Output</h3>
              ${outputFolderCard("abatch")}
              <div class="output-actions">
                <button type="button" id="abatch-process-btn" class="contrast">${uiIcon("zap")}Process All Audio</button>
                <button type="button" id="abatch-download-all" class="secondary" style="display: none">
                  ${uiIcon("download")}Download All (.zip)
                </button>
              </div>
              <small class="ui-hint">Estimated total output: <strong id="abatch-size-estimate">—</strong></small>

              <article class="info-card">
                <header class="card-header">
                  Batch Queue (<span id="abatch-count">0</span>)
                </header>
                <div id="abatch-queue" class="ui-list batch-queue"></div>
              </article>

              ${consoleCard("clear-console-btn-abatch", "log-console-abatch")}
            </div>
          </div>
        </div>`;

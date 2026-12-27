// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon, uiSwitch } from "../uiKit";
import { audioOutputCard, configCard, consoleCard, trimSectionsMarkup, trimTimelineHint, enhanceVoiceCard, transcriptExportCard, privacyNotice, outputFolderCard, saveTarget } from "./sharedCards";

/** Single-audio workspace (`src/audioWorkflow.ts`). */
export const AUDIO_MARKUP = /*html*/ `        <div id="audio-workspace" class="workshop-layout" style="display: none">
          <!-- Column 1: input / info -->
          <div class="workshop-sidebar">
            <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
            <article class="info-card">
              <header class="card-header">
                Original Audio Player
              </header>
              <audio id="audio-preview" class="media-player" controls></audio>
              <canvas id="audio-waveform" class="audio-waveform"></canvas>
              <small class="ui-hint player-caption">
                Play to preview, click the waveform to seek; enable trimming below to clip a time range.
              </small>
            </article>

            <article class="info-card">
              <header class="card-header">
                Audio Attributes
              </header>
              <div class="meta-grid">
                <div class="meta-item">
                  <span class="meta-label">File Name</span>
                  <span id="audio-meta-name" class="meta-file-name">-</span>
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
            <form id="audio-form" class="settings-stack">
              ${configCard({ id: "panel-audio-trim", icon: "scissors", title: "Time Crop & Trim" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "audio-enable-trim", label: "Trim / keep sections" })}
                <div id="audio-trim-controls" class="ui-switch-body">
                  <div id="audio-trim-timeline" class="ui-stack"></div>
                  ${trimTimelineHint("audio")}

                  ${trimSectionsMarkup("audio-", "audio")}
                </div>
                </div>
              `)}

              ${enhanceVoiceCard("audio")}

              ${audioOutputCard("audio")}
            </form>
          </div>

          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
            ${outputFolderCard("audio")}
            <div class="output-actions">
              <button type="submit" form="audio-form" id="audio-process-btn" class="contrast">${uiIcon("zap")}Convert & Process Audio</button>
              <button type="button" id="audio-cancel-btn" class="secondary" style="display: none">${uiIcon("close")}Cancel Conversion</button>
              <div class="size-estimate">
                Estimated output: <strong id="audio-size-estimate">—</strong>
                <small class="ui-hint">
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
                <h4 class="progress-heading">
                  <span id="audio-progress-title">Processing audio...</span>
                  <strong id="audio-progress-pct">0%</strong>
                </h4>
                <progress id="audio-progress" value="0" max="100"></progress>
              </article>
            </section>

            <section id="audio-result-section" style="display: none">
              <article class="result-card">
                <header class="card-header success">Processed Audio</header>
                <audio id="audio-output-preview" class="media-player" controls></audio>
              </article>
              <ins class="success-note">
                <h3>${uiIcon("check")}Audio ready</h3>
                <p>
                  Processed directly in your browser. No server uploads occurred.
                </p>
                <div class="ui-cluster">
                  <a href="#" id="audio-download-anchor" download="audio_web_export.mp3" role="button" class="ui-btn-lg">
                    ${uiIcon("download")}<span id="audio-download-anchor-label">Download Processed Audio</span> ${saveTarget}
                  </a>
                  <span id="audio-output-size-tag" class="output-size">-</span>
                </div>
                <ol id="audio-section-results" class="ui-list section-results" hidden></ol>
              </ins>
            </section>

            ${consoleCard("clear-console-btn-audio", "log-console-audio")}
          </div>
        </div>`;

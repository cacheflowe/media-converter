// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon, uiRangeField, uiNumberField, uiSwitch } from "../uiKit";
import { configCard, consoleCard, socialFormatCard, enhanceVoiceCard, transcriptExportCard, privacyNotice, whisperSettings, upscaleCard, bgRemoveCard, outputFolderCard } from "./sharedCards";

/** Single-video workspace: info | settings | output. */
export const VIDEO_MARKUP = /*html*/ `        <div id="video-workspace" class="workshop-layout">
          <!-- Column 1: input / info -->
          <div class="workshop-sidebar">
            <h3 class="column-heading"><span class="column-step">1</span>Input</h3>
            <!-- Live Video Preview & Seeking -->
            <article class="info-card">
              <header class="card-header">
                Original Video Player
              </header>
              <div class="video-container">
                <video id="preview-video" controls muted playsinline preload="auto"></video>
                <!-- crop overlay is injected by src/cropEditor.ts -->
              </div>
              <small style="display: block; text-align: center; margin-top: 0.5rem; color: var(--pico-muted-color)">
                💡 Use player's controls or sliders to scrub frames for cutouts
              </small>
            </article>

            <!-- Source Video Properties -->
            <article class="info-card">
              <header class="card-header">
                Attributes & Metadata
              </header>

              <div class="meta-grid">
                <div class="meta-item">
                  <span class="meta-label">File Name</span>
                  <span id="meta-name" style="word-break: break-all; font-weight: 500">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">File Size</span>
                  <span id="meta-size">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Duration</span>
                  <span id="meta-duration">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Resolution</span>
                  <span id="meta-resolution">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Aspect Ratio</span>
                  <span id="meta-aspect">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Video Codec</span>
                  <span id="meta-vcodec">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Original FPS</span>
                  <span id="meta-fps">-</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">Audio Tracks</span>
                  <span id="meta-atrack">-</span>
                </div>
              </div>

              <div
                style="
                  background-color: var(--pico-card-sectioning-background-color);
                  border: 1px solid var(--pico-muted-border-color);
                  border-radius: 6px;
                  padding: 0.75rem;
                "
              >
                <strong style="font-size: 0.85rem; display: block; margin-bottom: 0.25rem"
                  >📝 Embedded Metadata Tags</strong
                >
                <pre id="meta-tags" style="margin: 0; font-size: 0.8rem; max-height: 120px; overflow-y: auto">
None detected</pre
                >
              </div>
              ${privacyNotice("video")}
            </article>
            <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
            <div class="folder-panel-slot" data-folder-panel-slot></div>
          </div>
          <!-- Column 2: conversion settings -->
          <div class="workshop-main">
            <h3 class="column-heading"><span class="column-step">2</span>Edit & Configure</h3>
            <!-- Settings & Form Options Block -->
            <form id="conversion-form" class="settings-stack" style="margin-bottom: 0">
                ${configCard({ id: "panel-trim", title: "✂️ Time Crop & Trim" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "enable-trim", name: "enable-trim", label: "Trim / keep sections" })}
                <div id="trim-controls-group" class="ui-switch-body">
                  <!-- Phone-only copy of the player, so the frame under the handles is visible without scrolling up -->
                  <div class="trim-mobile-preview">
                    <canvas id="trim-mobile-canvas" aria-label="Frame at the trim handles"></canvas>
                  </div>
                  <div id="trim-timeline" class="ui-stack"></div>
                  <small class="ui-hint">
                    Drag the handles to set the start and end, or drag the highlighted range to move it. Press the
                    filmstrip to scrub. Hold <kbd>Shift</kbd> for frame-by-frame precision (touch: drag down, then
                    sideways). Type exact times (<code>1:02.5</code> or <code>62.5</code>) in Start / End.
                  </small>

                  <div class="trim-sections">
                    <div class="trim-sections-header">
                      <span style="font-weight: 500; font-size: 0.9rem">Sections</span>
                      <span>Output length: <span class="time-val" id="trim-total">0.00s</span></span>
                    </div>
                    <ol id="trim-section-list" class="trim-section-list"></ol>
                    <button type="button" id="trim-add-section" class="secondary outline">+ Add Section</button>
                    <small class="ui-hint">
                      Click a section to edit it with the handles. Multiple sections are joined in time order;
                      new sections start at the player's current position. ${uiIcon("download")} exports one section
                      on its own, with all your other settings.
                    </small>
                    <div class="ui-stack trim-separate">
                      ${uiSwitch({ id: "trim-separate", name: "trim-separate", label: "Export sections as separate files" })}
                      <small class="ui-hint">
                        Convert makes one file per section instead of joining them: download them together as a ZIP,
                        or one at a time. Fast Copy works here too, since nothing is joined.
                      </small>
                    </div>
                  </div>
                </div>
                </div>
              
                `)}

                ${configCard({ id: "panel-scenes", title: `${uiIcon("scenes")} Scene Detection` }, /*html*/ `
                <p class="ui-hint">Finds the cuts between shots. Each scene can be played, downloaded as its own clip, or sent to Time Crop. Tick several to keep them as Time Crop sections and export one re-stitched video.</p>
                <div class="grid" style="margin-bottom: 0">
                  <div>
                    <label for="scene-sensitivity">Sensitivity</label>
                    <select id="scene-sensitivity">
                      <option value="low">Low (hard cuts only)</option>
                      <option value="medium" selected>Medium</option>
                      <option value="high">High (similar-looking shots too)</option>
                      <option value="very-high">Very high (subtle changes; may split moving shots)</option>
                    </select>
                  </div>
                  <div>
                    <label for="scene-min-length">Shortest scene</label>
                    <select id="scene-min-length">
                      <option value="0.5">0.5 s</option>
                      <option value="1" selected>1 s</option>
                      <option value="2">2 s</option>
                      <option value="5">5 s</option>
                    </select>
                  </div>
                </div>
                <div class="ui-toolbar ui-toolbar--compact">
                  <button type="button" id="scene-detect-btn" class="secondary">${uiIcon("scenes")}Detect scenes</button>
                  <button type="button" id="scene-cancel-btn" class="secondary outline" hidden>Cancel</button>
                </div>
                <progress id="scene-progress" max="1" hidden></progress>
                <p id="scene-status" class="ui-hint" aria-live="polite"></p>
                <div id="scene-results" class="ui-stack" hidden>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="scene-select-all" class="secondary outline ui-btn-sm">Select all</button>
                    <button type="button" id="scene-select-none" class="secondary outline ui-btn-sm">Select none</button>
                  </div>
                  <ol id="scene-list" class="scene-list"></ol>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="scene-keep-btn">Keep selected in trim</button>
                    <button type="button" id="scene-export-btn" class="secondary">${uiIcon("download")}Download clips</button>
                  </div>
                  <small class="ui-hint">
                    Keeping scenes turns on Time Crop with one section per run of selected scenes; the main export then
                    joins them with all your other settings. <strong>Trim to scene</strong> keeps just that scene.
                    Downloaded clips use the Output Format, codec and quality only.
                  </small>
                </div>
                `)}

                ${configCard({ id: "panel-transcript-edit", title: `${uiIcon("transcript")} Edit by Transcript` }, /*html*/ `
                <p class="ui-hint">
                  Edit the video like a document: cut words, sentences, pauses and filler sounds from the transcript.
                  Cuts become Time Crop sections, so the preview and every export follow them. Transcribed in your
                  browser with Whisper; Captions and this panel share one transcript.
                </p>
                ${whisperSettings("transcript-edit")}
                <div class="ui-toolbar ui-toolbar--compact">
                  <button type="button" id="transcript-edit-transcribe" class="secondary">${uiIcon("transcript")}Transcribe</button>
                  <button type="button" id="transcript-edit-cancel" class="secondary outline" hidden>Cancel</button>
                </div>
                <progress id="transcript-edit-progress" max="1" hidden></progress>
                <p id="transcript-edit-status" class="ui-hint" aria-live="polite"></p>
                <div id="transcript-edit-results" class="ui-stack" hidden>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="transcript-edit-fillers" class="secondary outline ui-btn-sm">${uiIcon("scissors")}Cut fillers</button>
                    <button type="button" id="transcript-edit-pauses" class="secondary outline ui-btn-sm">${uiIcon("scissors")}Cut pauses</button>
                    <button type="button" id="transcript-edit-undo" class="secondary outline ui-btn-sm" disabled>${uiIcon("undo")}Undo</button>
                    <button type="button" id="transcript-edit-restore" class="secondary outline ui-btn-sm" disabled>${uiIcon("restart")}Restore all</button>
                  </div>
                  <div id="transcript-edit-doc" class="transcript-doc" tabindex="0" role="group" aria-label="Transcript" aria-describedby="transcript-edit-help"></div>
                  <div class="ui-toolbar ui-toolbar--compact">
                    <button type="button" id="transcript-edit-toggle" class="ui-btn-sm" disabled>${uiIcon("scissors")}Cut selection</button>
                    <button type="button" id="transcript-edit-sentence" class="secondary outline ui-btn-sm" disabled>Select sentence</button>
                  </div>
                  <p id="transcript-edit-summary" class="ui-hint" aria-live="polite"></p>
                  <details class="ui-disclosure">
                    <summary>Pause and padding settings</summary>
                    ${uiRangeField({ id: "transcript-edit-pause-min", label: "Pauses longer than", min: 0.3, max: 3, step: 0.1, value: 0.8, format: "{v} s" })}
                    ${uiRangeField({ id: "transcript-edit-padding", label: "Keep around each cut", min: 0, max: 0.5, step: 0.05, value: 0.15, format: "{v} s" })}
                  </details>
                  <small id="transcript-edit-help" class="ui-hint">
                    Click a word to jump there. Drag across words or <kbd>Shift</kbd>+click to select, double-click for a
                    sentence, then <kbd>Delete</kbd> to cut (again to restore); arrow keys move the selection and
                    <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes. Click a pause to cut it. Your cuts replace the Time Crop sections.
                    Whisper often leaves out "um" and "uh", so Cut fillers only finds the ones it wrote down.
                  </small>
                </div>
                `)}

                <!-- Spatial crop / framing -->
                ${configCard({ id: "panel-crop", title: "🔲 Crop / Frame" }, /*html*/ `
                  <div class="ui-switch-group">
                    ${uiSwitch({ id: "enable-crop-video", name: "enable-crop-video", label: "Crop the frame" })}
                  <div id="crop-controls-group" class="ui-switch-body">
                    <small style="display: block; color: var(--pico-muted-color); margin-bottom: 0.75rem; font-size: 0.75rem">
                      💡 Drag the box or its corners on the preview to set the crop region.
                    </small>
                    <div class="grid" style="margin-bottom: 0.5rem">
                      <div>
                        <label for="crop-x">X</label>
                        <input type="number" id="crop-x" min="0" value="0" />
                      </div>
                      <div>
                        <label for="crop-y">Y</label>
                        <input type="number" id="crop-y" min="0" value="0" />
                      </div>
                    </div>
                    <div class="grid" style="margin-bottom: 0.5rem">
                      <div>
                        <label for="crop-w">Width</label>
                        <input type="number" id="crop-w" min="1" value="1" />
                      </div>
                      <div>
                        <label for="crop-h">Height</label>
                        <input type="number" id="crop-h" min="1" value="1" />
                      </div>
                    </div>
                    <div class="grid" style="margin-bottom: 0">
                      <button type="button" id="crop-full" class="secondary">Use Full Frame</button>
                      <button type="button" id="crop-square" class="secondary">Centered Square</button>
                    </div>
                  </div>
                  </div>
                `)}

                ${socialFormatCard("video")}

                <!-- Box 2: Aspect and Dimension Resizing -->
                ${upscaleCard("", {
                  defaultModel: "fast",
                  hint: "Every frame is upscaled locally on your GPU, so expect this to run well below real time. Applied after crop and before resize.",
                })}

                ${bgRemoveCard("video", "video", { preview: true })}

                ${configCard({ id: "panel-resize", title: "📐 Resolution & Aspect Ratio Resize" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "enable-resize", name: "enable-resize", label: "Resize the video" })}
                <div id="resize-controls-group" class="ui-switch-body">
                  <fieldset>
                    <label for="resize-preset">Preset Dimensions</label>
                    <select id="resize-preset" name="resize-preset">
                      <option value="custom" selected>Custom Size</option>
                      <option value="1920">1080p Full HD (Max 1920px)</option>
                      <option value="1280">720p HD (Max 1280px)</option>
                      <option value="854">480p SD (Max 854px)</option>
                      <option value="640">360p (Max 640px)</option>
                      <option value="square-1080">Square 1:1 HD (1080x1080)</option>
                      <option value="square-720">Square 1:1 Standard (720x720)</option>
                    </select>
                  </fieldset>

                  <div class="grid" style="margin-bottom: 0.5rem">
                    <div>
                      ${uiNumberField({ id: "resize-width", name: "resize-width", label: "Width", unit: "px", min: 16, placeholder: "Original width" })}
                    </div>
                    <div>
                      ${uiNumberField({ id: "resize-height", name: "resize-height", label: "Height", unit: "px", min: 16, placeholder: "Original height" })}
                    </div>
                  </div>

                  <div class="grid" style="align-items: center; margin-top: 0.5rem">
                    <div>
                      <label for="preserve-aspect">
                        <input type="checkbox" id="preserve-aspect" name="preserve-aspect" checked />
                        Lock Aspect Ratio
                      </label>
                    </div>
                    <div>
                      <label for="resize-fit">Fit Mode</label>
                      <select id="resize-fit" name="resize-fit">
                        <option value="fill">Fill (Stretch)</option>
                        <option value="contain" selected>Contain (Letterbox)</option>
                        <option value="cover">Cover (Crop)</option>
                      </select>
                    </div>
                  </div>
                </div>
                </div>
              
                `)}

                ${configCard({ id: "panel-codec", title: "💿 Output Format & Codec" }, /*html*/ `
                  <fieldset>
                    <label for="fast-copy-tag">
                      <input type="checkbox" id="fast-copy-tag" name="fast-copy-tag" />
                      Copy original video stream (no re-encoding)
                    </label>
                    <small class="ui-hint">
                      Trim without quality loss. Video transforms and encoding settings are unavailable while copying.
                    </small>
                  </fieldset>
                  <div id="video-codec-controls" class="grid" style="margin-bottom: 0">
                    <div>
                      <label for="out-format">Output Format / Container</label>
                      <select id="out-format" name="out-format">
                        <option value="mp4" selected>MP4 (.mp4) - Most Compatible</option>
                        <option value="webm">WebM (.webm) - Modern Open-Source</option>
                      </select>
                    </div>
                    <div>
                      <label for="out-vcodec">Video Encoder Codec</label>
                      <select id="out-vcodec" name="out-vcodec">
                        <option value="avc" selected>H.264 / AVC (High compatibility)</option>
                        <option value="hevc">H.265 / HEVC (High compression)</option>
                      </select>
                    </div>
                  </div>
                `)}

                ${configCard({ id: "panel-compression", title: "🗜️ Compression & Quality" }, /*html*/ `
                  <div class="slider-group" style="margin-bottom: 0">
                    ${uiRangeField({ id: "out-quality", name: "out-quality", label: "Video quality", min: 1, max: 5, step: 1, value: 3, readoutId: "out-quality-val", readout: "Medium", readoutClass: "time-val-primary", after: '<span id="out-quality-rate" class="quality-rate">~3.5 Mbps</span>', scale: ["Smaller file", "Better quality"] })}
                    <small id="quality-help" class="ui-hint">Balanced bitrate and visual fidelity for typical social/web sharing.</small>

                    <!-- Custom Bitrate Override Option -->
                    <div
                      style="
                        margin-top: 1rem;
                        border-top: 1px dashed var(--pico-muted-border-color);
                        padding-top: 0.75rem;
                      "
                    >
                      <div class="ui-switch-group">
                        ${uiSwitch({ id: "use-custom-bitrate", name: "use-custom-bitrate", label: "Set an explicit target bitrate" })}
                      <div id="custom-bitrate-group" class="ui-switch-body">
                        <div class="grid" style="align-items: center; margin-bottom: 0">
                          <div>
                            <label for="custom-bitrate" style="font-size: 0.8rem">Target Bitrate (bps):</label>
                            <input
                              type="number"
                              id="custom-bitrate"
                              name="custom-bitrate"
                              placeholder="e.g. 3500000"
                              min="100000"
                              step="50000"
                              value="3500000"
                              style="margin-bottom: 0"
                            />
                          </div>
                          <div style="display: flex; align-items: flex-end; padding-top: 1.4rem">
                            <span class="time-val" id="custom-bitrate-mbps-label" style="font-weight: bold; padding: 8px 12px">3.50 Mbps</span>
                          </div>
                        </div>
                        <small style="display: block; color: var(--pico-muted-color); margin-top: 0.25rem">
                          💡 Provide standard bits per second (e.g. 5,000,000 is 5.0 Mbps, 800,000 is 800 kbps).
                        </small>
                      </div>
                      </div>
                    </div>
                  </div>
                `)}

                ${configCard({ id: "panel-rotation", title: "🔄 Rotation" }, /*html*/ `
                  <div class="grid" style="align-items: center; margin-bottom: 0">
                    <div>
                      <label for="rotate-correction">Rotation Correction</label>
                      <select id="rotate-correction" name="rotate-correction">
                        <option value="0" selected>0° (Keep natural state)</option>
                        <option value="90">90° Clockwise</option>
                        <option value="180">180° Half-flip</option>
                        <option value="270">270° Counter-Clockwise</option>
                      </select>
                    </div>
                    <div>
                      <fieldset style="margin-bottom: 0; padding-top: 1.25rem">
                        <label for="allow-rot-metadata">
                          <input type="checkbox" id="allow-rot-metadata" name="allow-rot-metadata" checked />
                          Allow Rotation Metadata
                        </label>
                      </fieldset>
                    </div>
                  </div>
                `)}

                ${configCard({ id: "panel-rife", title: "✨ AI Frame Interpolation (RIFE)" }, /*html*/ `
                <div class="ui-switch-group">
                  ${uiSwitch({ id: "enable-rife", name: "enable-rife", label: "Enable AI frame interpolation" })}
                <div id="rife-controls-group" class="ui-switch-body">
                  <p class="rife-source">Source frame rate: <strong id="rife-source-fps">-</strong></p>
                  <div class="rife-presets ui-segmented" role="group" aria-label="Frame interpolation presets">
                    <button type="button" class="ui-segmented-item" id="rife-preset-smooth" aria-pressed="false" title="Same speed, higher frame rate">Smoother</button>
                    <button type="button" class="ui-segmented-item" id="rife-preset-slowmo" aria-pressed="false" title="Same frame rate, slowed down">Slow motion</button>
                  </div>
                  <div class="rife-grid">
                    <div>
                      <label for="rife-speed" style="font-size: 0.8rem">Playback speed:</label>
                      <select id="rife-speed" name="rife-speed" style="margin-bottom: 0">
                        <option value="1" selected>1× (normal)</option>
                        <option value="0.75">0.75×</option>
                        <option value="0.5">0.5×</option>
                        <option value="0.25">0.25×</option>
                        <option value="0.125">0.125×</option>
                      </select>
                    </div>
                    <div>
                      <label for="rife-fps" style="font-size: 0.8rem">Output frame rate:</label>
                      <select id="rife-fps" name="rife-fps" style="margin-bottom: 0">
                        <option value="source">Source rate</option>
                        <option value="24">24 FPS</option>
                        <option value="30">30 FPS</option>
                        <option value="48">48 FPS</option>
                        <option value="50">50 FPS</option>
                        <option value="60" selected>60 FPS</option>
                        <option value="90">90 FPS</option>
                        <option value="120">120 FPS</option>
                      </select>
                    </div>
                    <div id="rife-audio-wrap" class="rife-audio">
                      <label for="rife-audio" style="font-size: 0.8rem">Audio:</label>
                      <select id="rife-audio" name="rife-audio" style="margin-bottom: 0">
                        <option value="stretch" selected>Keep pitch</option>
                        <option value="pitch">Pitch follows speed</option>
                        <option value="remove">Remove</option>
                      </select>
                    </div>
                  </div>
                  <small id="rife-summary" class="ui-callout"></small>
                  <small style="display: block; color: var(--pico-muted-color); font-size: 0.8rem">
                    RIFE synthesizes in-between frames from motion on your GPU (21 MB model, downloaded once).
                    It takes over frame timing, so the Speed &amp; Frame Rate panel is hidden while it's on.
                  </small>
                </div>
                </div>
                `)}

                ${configCard({ id: "panel-resample", title: "⏩ Speed & Frame Rate" }, /*html*/ `
                  <div class="ui-switch-group">
                    ${uiSwitch({ id: "enable-speed", name: "enable-speed", label: "Change speed / time-lapse" })}
                  <div id="speed-controls-group" class="ui-switch-body">
                    <div class="grid" style="align-items: end; margin-bottom: 0">
                      <div>
                        <label for="speed-factor" style="font-size: 0.8rem">Speed:</label>
                        <select id="speed-factor" name="speed-factor" style="margin-bottom: 0">
                          <option value="0.5">0.5× (slow motion)</option>
                          <option value="2">2×</option>
                          <option value="4" selected>4×</option>
                          <option value="8">8×</option>
                          <option value="16">16×</option>
                          <option value="32">32×</option>
                          <option value="64">64×</option>
                          <option value="custom">Custom…</option>
                        </select>
                      </div>
                      <div id="speed-custom-wrap" style="display: none">
                        <label for="speed-custom" style="font-size: 0.8rem">Custom speed (×):</label>
                        <input type="number" id="speed-custom" min="0.1" max="1000" step="0.1" value="10" style="margin-bottom: 0" />
                      </div>
                      <div>
                        <label for="speed-frames" style="font-size: 0.8rem">Frames:</label>
                        <select id="speed-frames" name="speed-frames" style="margin-bottom: 0">
                          <option value="skip" selected>Skip (sharp)</option>
                          <option value="blend">Blend (motion blur)</option>
                        </select>
                      </div>
                      <div>
                        <label for="speed-audio" style="font-size: 0.8rem">Audio:</label>
                        <select id="speed-audio" name="speed-audio" style="margin-bottom: 0">
                          <option value="stretch" selected>Keep pitch</option>
                          <option value="pitch">Pitch follows speed</option>
                          <option value="remove">Remove</option>
                        </select>
                      </div>
                    </div>
                    <small style="display: block; color: var(--pico-muted-color); margin-top: 0.5rem; font-size: 0.8rem">
                      Output length: <span class="time-val" id="speed-output-length">-</span><br />
                      <strong>Keep pitch</strong> time-stretches the audio so voices and music stay in tune;
                      <strong>Pitch follows speed</strong> plays it faster like a tape. The audio panel's Mute still
                      wins, and audio is re-encoded. The output frame rate is the source rate, or the target below
                      when resampling is on. <strong>Blend</strong> averages all the source frames that land in
                      each output frame.
                    </small>
                  </div>
                  </div>

                  <div class="ui-switch-group">
                    ${uiSwitch({ id: "enable-fps", name: "enable-fps", label: "Resample / normalize frame rate (FPS)" })}
                  <div id="fps-controls-group" class="ui-switch-body">
                    <div class="grid" style="align-items: center; margin-bottom: 0">
                      <div>
                        <label for="target-fps" style="font-size: 0.8rem">Target Frame Rate (FPS):</label>
                        <select id="target-fps" name="target-fps" style="margin-bottom: 0">
                          <option value="15">15 FPS (Classic / Low bandwidth)</option>
                          <option value="24">24 FPS (Cinematic standard)</option>
                          <option value="25">25 FPS (PAL standard)</option>
                          <option value="30" selected>30 FPS (Standard smooth NTSC)</option>
                          <option value="50">50 FPS (PAL high-framerate)</option>
                          <option value="60">60 FPS (Ultra smooth / gaming standard)</option>
                        </select>
                      </div>
                      <div id="fps-mode-wrap">
                        <label for="fps-mode" style="font-size: 0.8rem">Resampling Mode:</label>
                        <select id="fps-mode" name="fps-mode" style="margin-bottom: 0">
                          <option value="duplicate" selected>Frame Repeating (Fast / Standard)</option>
                          <option value="blend">Traditional Bidirectional Blending (Smooth)</option>
                        </select>
                      </div>
                    </div>
                    <small style="display: block; color: var(--pico-muted-color); margin-top: 0.5rem; font-size: 0.8rem">
                      💡 <strong>Bidirectional Blending</strong> uses hardware-accelerated 2D canvas interpolation to
                      blend adjacent source frames dynamically, making video playback look cinematic and ultra-smooth
                      on higher frame rates.
                    </small>
                  </div>
                  </div>
                `)}

                ${configCard({ id: "panel-video-audio", title: "🎵 Add Audio" }, /*html*/ `
                  <fieldset id="video-audio-fields">
                    <label for="video-audio-file">Import an audio file</label>
                    <input type="file" id="video-audio-file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.opus,.aac,.weba" />
                    <p id="video-audio-name" class="ui-hint"></p>
                    <div id="video-audio-controls" hidden>
                      <div class="ui-switch-group">
                      ${uiSwitch({ id: "video-audio-enable", label: "Use added audio" })}
                      <div class="ui-switch-body">
                      <label for="video-audio-mode">Combine with video audio</label>
                      <select id="video-audio-mode">
                        <option value="replace">Replace original audio</option>
                        <option value="mix">Mix with original audio</option>
                      </select>
                      ${uiRangeField({ id: "video-audio-original-volume", wrapperId: "video-audio-original-row", hidden: true, label: "Original volume", min: 0, max: 100, step: 1, value: 100, readoutId: "video-audio-original-value", readout: "100%" })}
                      ${uiRangeField({ id: "video-audio-added-volume", label: "Added audio volume", min: 0, max: 100, step: 1, value: 100, readoutId: "video-audio-added-value", readout: "100%" })}
                      <div id="video-audio-timeline"></div>
                      <div class="audio-mix-grid">
                        ${uiNumberField({ id: "video-audio-trim-start", label: "Audio trim start", unit: "s", min: 0, step: "any", value: 0 })}
                        ${uiNumberField({ id: "video-audio-trim-end", label: "Audio trim end", unit: "s", min: 0, step: "any" })}
                        ${uiNumberField({ id: "video-audio-offset", label: "Start in edited video", unit: "s", min: 0, step: "any", value: 0 })}
                        ${uiNumberField({ id: "video-audio-fade-in", label: "Fade in", unit: "s", min: 0, step: "any", value: 0 })}
                        ${uiNumberField({ id: "video-audio-fade-out", label: "Fade out", unit: "s", min: 0, step: "any", value: 0 })}
                      </div>
                      <p class="ui-hint">
                        Placement is on the final timeline, after video trims and speed changes. Video length stays
                        unchanged; excess audio is cut off, and the added audio plays at its original speed.
                        Fades apply to its audible portion. Lower the levels if mixing causes clipping.
                      </p>
                      <p class="ui-hint">
                        When enabled, this replaces the audio output and Enhance Voice settings:
                        stereo 48 kHz, 128 kbps AAC (MP4) or Opus (WebM).
                        Choose the caption source in Captions below. Extract Audio still uses the original video's audio.
                      </p>
                      </div>
                      </div>
                      <div class="ui-toolbar">
                        <button type="button" id="video-audio-preview-button" class="outline">Prepare mix preview</button>
                        <button type="button" id="video-audio-remove" class="outline secondary">Remove audio</button>
                      </div>
                    </div>
                  </fieldset>
                  <div class="audio-narration">
                    <h5>Record narration</h5>
                    <p class="ui-hint">
                      Record from the current playhead while a muted preview follows the edited speed and kept
                      sections. Recording stops at the end of the video. Keeping a take replaces any added audio;
                      discarding it leaves your existing audio unchanged.
                    </p>
                    <label><input type="checkbox" id="video-narration-mic" /> Choose / test microphone</label>
                    <div id="video-narration-device-row" class="screen-mic-device" style="display: none">
                      <div class="capture-field">
                        <label for="video-narration-device">Microphone device</label>
                        <select id="video-narration-device"></select>
                      </div>
                      <div class="capture-meter" title="Narration microphone level"><span id="video-narration-level"></span></div>
                    </div>
                    <div class="ui-toolbar">
                      <button type="button" id="video-narration-record" class="outline">Record narration</button>
                      <button type="button" id="video-narration-stop" hidden>Stop &amp; use narration</button>
                      <button type="button" id="video-narration-discard" class="outline secondary" hidden>Discard take</button>
                    </div>
                    <div id="video-narration-progress" class="narration-progress" hidden>
                      <div class="narration-clock">
                        <span><small id="video-narration-elapsed-label">Starts at</small><output id="video-narration-elapsed" class="time-val">0:00.00</output></span>
                        <span><small>Time left</small><output id="video-narration-left" class="time-val time-val-primary">0:00.00</output></span>
                      </div>
                      <div id="video-narration-timeline"></div>
                    </div>
                    <p id="video-narration-status" class="ui-hint" role="status" aria-live="polite"></p>
                    <div id="video-narration-preview" class="audio-mix-preview"></div>
                  </div>
                  <button type="button" id="video-audio-cancel" class="outline secondary" hidden>Cancel audio preparation</button>
                  <p id="video-audio-status" class="ui-hint" role="status" aria-live="polite"></p>
                  <div id="video-audio-preview" class="audio-mix-preview"></div>
                `)}

                <!-- Box 4: Audio Track Handling -->
                ${configCard({ id: "panel-audio", title: "🔊 Audio Stream Handlers" }, /*html*/ `
                <fieldset>
                  <legend style="font-weight: 500; font-size: 0.95rem; margin-bottom: 0.5rem">
                    Audio Mode Select
                  </legend>
                  <label for="audio-mode-copy">
                    <input type="radio" id="audio-mode-copy" name="audio-mode" value="copy" checked />
                    ⚡ Retain Original Audio Stream (Raw Copy)
                  </label>
                  <label for="audio-mode-transcode">
                    <input type="radio" id="audio-mode-transcode" name="audio-mode" value="transcode" />
                    ⚙️ Transcode / Convert Audio
                  </label>
                  <label for="audio-mode-mute">
                    <input type="radio" id="audio-mode-mute" name="audio-mode" value="mute" />
                    🔇 Strip Audio Track (Mute Video)
                  </label>
                </fieldset>

                <div
                  id="audio-transcode-controls"
                  style="
                    display: none;
                    border-top: 1px solid var(--pico-muted-border-color);
                    padding-top: 1rem;
                    margin-top: 0.5rem;
                  "
                >
                  <div class="grid" style="margin-bottom: 0.5rem">
                    <div>
                      <label for="audio-codec">Audio Codec</label>
                      <select id="audio-codec" name="audio-codec">
                        <option value="aac" selected>AAC (Highly compatible)</option>
                        <option value="opus">Opus (High quality, lower bitrate)</option>
                        <option value="mp3">MP3</option>
                        <option value="flac">FLAC (Lossless)</option>
                      </select>
                    </div>
                    <div>
                      <label for="audio-bitrate">Bitrate</label>
                      <select id="audio-bitrate" name="audio-bitrate">
                        <option value="64000">64 kbps (Mobile optimization)</option>
                        <option value="128000" selected>128 kbps (Balanced)</option>
                        <option value="192000">192 kbps (High Fidelity)</option>
                        <option value="320000">320 kbps (Premium)</option>
                      </select>
                    </div>
                  </div>

                  <div class="grid" style="margin-bottom: 0">
                    <div>
                      <label for="audio-channels">Channels</label>
                      <select id="audio-channels" name="audio-channels">
                        <option value="0" selected>Original Channels</option>
                        <option value="1">1 (Mono)</option>
                        <option value="2">2 (Stereo)</option>
                      </select>
                    </div>
                    <div>
                      <label for="audio-samplerate">Sample Rate</label>
                      <select id="audio-samplerate" name="audio-samplerate">
                        <option value="0" selected>Original Sample Rate</option>
                        <option value="44100">44,100 Hz</option>
                        <option value="48000">48,000 Hz</option>
                        <option value="32000">32,000 Hz</option>
                      </select>
                    </div>
                  </div>
                </div>
              
                `)}

                ${enhanceVoiceCard("video")}

                <!-- Speech-to-text captions (src/captionPanel.ts): transcribe, export subtitles, burn in -->
                ${configCard({ id: "panel-captions", title: "💬 Captions" }, /*html*/ `
                  <small style="color: var(--pico-muted-color); display: block; margin-bottom: 0.75rem">
                    Transcribes the selected audio with Whisper, in your browser. The whole source is transcribed,
                    so you can adjust trims and placement afterwards without transcribing again.
                  </small>
                  <label for="caption-source">Caption source</label>
                  <select id="caption-source">
                    <option value="original">Original soundtrack</option>
                    <option value="added" disabled>Added audio / narration (add audio first)</option>
                  </select>
                  <small id="caption-source-hint" class="ui-hint">
                    Editor times refer to the original video. Preview, subtitle downloads, and burn-in follow the edited video.
                  </small>
                  ${whisperSettings("caption")}
                  <small style="color: var(--pico-muted-color); display: block; margin-bottom: 0.75rem">
                    Downloads the model on first use, then it's cached: base is about 80 MB (200 MB with a GPU), small
                    about 250 MB (600 MB with a GPU). Fast with a GPU (WebGPU); much slower without. Phones use the CPU, where Fast is the better pick.
                  </small>
                  <div class="grid" style="margin-bottom: 0.25rem">
                    <button type="button" id="caption-transcribe" class="secondary">📝 Transcribe</button>
                    <button type="button" id="caption-cancel" class="secondary outline" style="display: none">Cancel</button>
                  </div>
                  <progress id="caption-progress" style="display: none"></progress>
                  <small id="caption-status" style="color: var(--pico-muted-color)"></small>

                  <div id="caption-results" style="display: none; margin-top: 0.75rem">
                    <div class="ui-switch-group">
                    ${uiSwitch({ id: "caption-burn", label: "Burn captions into the video (shown on the player)", checked: true })}
                    <div class="ui-switch-body">
                    <div class="grid caption-style-grid">
                      <div>
                        <label for="caption-position">Position</label>
                        <select id="caption-position">
                          <option value="bottom" selected>Bottom</option>
                          <option value="middle">Middle</option>
                          <option value="top">Top</option>
                        </select>
                      </div>
                      <div>
                        <label for="caption-size">Size</label>
                        <select id="caption-size">
                          <option value="small">Small</option>
                          <option value="medium" selected>Medium</option>
                          <option value="large">Large</option>
                        </select>
                      </div>
                      <div>
                        <label for="caption-color">Highlight</label>
                        <select id="caption-color">
                          <option value="yellow" selected>Yellow</option>
                          <option value="green">Green</option>
                          <option value="pink">Pink</option>
                          <option value="cyan">Cyan</option>
                          <option value="none">None</option>
                        </select>
                      </div>
                    </div>
                    <fieldset>
                      <label for="caption-uppercase">
                        <input type="checkbox" id="caption-uppercase" checked /> UPPERCASE
                      </label>
                    </fieldset>
                    </div>
                    </div>
                    <div class="caption-results-header">
                      <span id="caption-summary"></span>
                      <span>
                        <button type="button" id="caption-download-srt" class="secondary outline">⬇️ .srt</button>
                        <button type="button" id="caption-download-vtt" class="secondary outline">⬇️ .vtt</button>
                      </span>
                    </div>
                    <!-- Copy of the player (crop area + captions), so the frame stays in view while editing -->
                    <div class="caption-preview">
                      <canvas id="caption-preview-canvas" aria-label="Preview with captions. Click to play or pause."></canvas>
                      <span id="caption-preview-state" class="caption-preview-state">▶</span>
                    </div>
                    <div class="ui-toolbar ui-toolbar--compact caption-toolbar">
                      <button type="button" id="caption-add" class="secondary outline ui-btn-sm" title="Add a caption at the playhead">${uiIcon("plus")}Add at playhead</button>
                      <button type="button" id="caption-undo" class="secondary outline ui-btn-sm" title="Undo (Ctrl+Z)" disabled>${uiIcon("undo")}Undo</button>
                      <button type="button" id="caption-reset" class="secondary outline ui-btn-sm" title="Discard edits and regroup the transcript" disabled>${uiIcon("restart")}Reset</button>
                      <span class="caption-shift" title="Move every caption earlier or later, if they lead or lag the speech">
                        Shift all
                        <button type="button" id="caption-shift-earlier" class="secondary outline ui-btn-sm" title="All captions 0.05 s earlier" aria-label="All captions 0.05 s earlier">${uiIcon("prev")}</button>
                        <span id="caption-shift-value" class="time-val">0.00 s</span>
                        <button type="button" id="caption-shift-later" class="secondary outline ui-btn-sm" title="All captions 0.05 s later" aria-label="All captions 0.05 s later">${uiIcon("next")}</button>
                      </span>
                    </div>
                    <ol id="caption-list" class="caption-list"></ol>
                    <small style="color: var(--pico-muted-color); display: block; margin-top: 0.35rem">
                      Click a caption to jump there and edit it. Edits keep the word timing, so the highlight stays in sync.
                    </small>
                  </div>
                `)}

                <!-- Extract just the audio track, as a download or straight into the audio editor -->
                ${configCard({ id: "panel-extract-audio", title: "🎵 Extract Audio" }, /*html*/ `
                  <small style="color: var(--pico-muted-color); display: block; margin-bottom: 0.75rem">
                    Pull the audio out of this video. Follows the trim / sections above; Export also applies
                    Enhance Voice if it's on.
                  </small>
                  <div class="grid" style="margin-bottom: 0.5rem">
                    <div>
                      <label for="extract-format">Format</label>
                      <select id="extract-format" name="extract-format">
                        <option value="mp3" selected>MP3 (.mp3)</option>
                        <option value="m4a">M4A / AAC (.m4a)</option>
                        <option value="opus">Opus (.ogg)</option>
                        <option value="wav">WAV (.wav, lossless)</option>
                        <option value="flac">FLAC (.flac, lossless)</option>
                      </select>
                    </div>
                    <div>
                      <label for="extract-bitrate">Bitrate</label>
                      <select id="extract-bitrate" name="extract-bitrate">
                        <option value="128000">128 kbps</option>
                        <option value="192000" selected>192 kbps</option>
                        <option value="256000">256 kbps</option>
                        <option value="320000">320 kbps</option>
                      </select>
                    </div>
                  </div>
                  <div class="grid" style="margin-bottom: 0.25rem">
                    <button type="button" id="extract-export-btn" class="secondary">⬇️ Export audio file</button>
                    <button type="button" id="extract-edit-btn" class="secondary outline" title="Sends the audio (as lossless WAV) to the audio editor, where you can trim it and enhance the voice">
                      ✂️ Open in audio editor
                    </button>
                  </div>
                  <small id="extract-status" style="color: var(--pico-muted-color)"></small>
                `)}

                <!-- Animated GIF export: honors trim, crop and speed from the panels above -->
                ${configCard({ id: "panel-gif", title: "🎞️ Export as GIF" }, /*html*/ `
                  <small style="color: var(--pico-muted-color); display: block; margin-bottom: 0.75rem">
                    Makes an animated GIF from this video. Follows the trim / sections, crop box and speed set above.
                    Frames are area-averaged down, share one palette, and unchanged pixels are skipped to keep it small.
                  </small>
                  <label for="gif-preset">Preset</label>
                  <select id="gif-preset" name="gif-preset">
                    <option value="tiny">Tiny (320 px, 10 fps, 64 colors)</option>
                    <option value="balanced" selected>Balanced (480 px, 12 fps, 128 colors)</option>
                    <option value="sharp">Sharp (640 px, 15 fps, 256 colors)</option>
                    <option value="led32">LED panel 32×32</option>
                    <option value="led64x32">LED panel 64×32</option>
                    <option value="custom" disabled>Custom</option>
                  </select>
                  <div class="grid" style="margin-bottom: 0.25rem">
                    <div>
                      ${uiNumberField({ id: "gif-width", label: "Width", unit: "px", min: 1, max: 1920, step: 1, value: 480 })}
                    </div>
                    <div>
                      ${uiNumberField({ id: "gif-height", label: "Height", unit: "px", min: 1, max: 1920, step: 1, placeholder: "auto" })}
                    </div>
                    <div>
                      <label for="gif-fps">Frame rate</label>
                      <input type="number" id="gif-fps" min="1" max="50" step="1" value="12" />
                    </div>
                  </div>
                  <div class="grid" style="margin-bottom: 0.25rem">
                    <div>
                      <label for="gif-colors">Palette</label>
                      <select id="gif-colors" name="gif-colors">
                        <option value="16">16 colors</option>
                        <option value="32">32 colors</option>
                        <option value="64">64 colors</option>
                        <option value="128" selected>128 colors</option>
                        <option value="256">256 colors</option>
                      </select>
                    </div>
                    <div>
                      <label for="gif-fit">Shape mismatch</label>
                      <select id="gif-fit" name="gif-fit">
                        <option value="fill" selected>Center-crop to fill</option>
                        <option value="stretch">Stretch</option>
                      </select>
                    </div>
                  </div>
                  <label for="gif-resample">Downsampling</label>
                  <select id="gif-resample" name="gif-resample">
                    <option value="area" selected>Area average (smooth)</option>
                    <option value="nearest">Nearest (pixel-exact, for pixel-block art)</option>
                  </select>
                  ${uiNumberField({ id: "gif-budget", label: "Size budget (0 = none)", unit: "MB", min: 0, max: 100, step: 0.1, value: 0 })}
                  ${uiRangeField({ id: "gif-tolerance", label: "Change tolerance", min: 0, max: 40, step: 1, value: 8, readoutId: "gif-tolerance-val", readout: "8", scale: ["Exact", "Smaller file"] })}
                  <small style="color: var(--pico-muted-color); display: block; margin: -0.5rem 0 0.75rem">
                    Pixels (and whole frames) that change less than this are kept as they were. Higher = smaller file.
                  </small>
                  <fieldset style="margin-bottom: 0.5rem">
                    <label for="gif-diff">
                      <input type="checkbox" id="gif-diff" checked />
                      Skip unchanged pixels (transparent)
                    </label>
                    <label for="gif-dither">
                      <input type="checkbox" id="gif-dither" />
                      Dither (ordered Bayer; usually shimmers at tiny sizes)
                    </label>
                    <label for="gif-punch">
                      <input type="checkbox" id="gif-punch" />
                      Boost contrast &amp; saturation slightly
                    </label>
                    <label for="gif-loop">
                      <input type="checkbox" id="gif-loop" checked />
                      Loop forever
                    </label>
                  </fieldset>
                  <div class="grid" style="margin-bottom: 0.25rem">
                    <button type="button" id="gif-export-btn" class="secondary">🎞️ Create GIF</button>
                    <button type="button" id="gif-estimate-btn" class="secondary outline" title="Encodes the first second or two and extrapolates">
                      📏 Estimate size
                    </button>
                  </div>
                  <button type="button" id="gif-cancel-btn" class="secondary outline" style="display: none">🛑 Cancel</button>
                  <progress id="gif-progress" value="0" max="100" style="display: none"></progress>
                  <small id="gif-status" style="color: var(--pico-muted-color); display: block" role="status"></small>
                  <div id="gif-result" style="display: none; margin-top: 0.75rem">
                    <div style="display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-start">
                      <figure style="margin: 0">
                        <img id="gif-preview-real" alt="GIF preview at actual size" style="image-rendering: pixelated; display: block; background: #000" />
                        <figcaption><small id="gif-real-caption">Actual size</small></figcaption>
                      </figure>
                      <figure id="gif-zoom-fig" style="margin: 0">
                        <img id="gif-preview-zoom" alt="GIF preview enlarged" style="image-rendering: pixelated; display: block; background: #000" />
                        <figcaption><small id="gif-zoom-caption">Enlarged</small></figcaption>
                      </figure>
                    </div>
                    <div id="gif-stats" style="margin: 0.75rem 0 0.5rem; font-size: 0.85rem"></div>
                    <a id="gif-download" role="button" class="secondary" href="#" download="animation.gif">⬇️ Download GIF</a>
                  </div>
                `)}

                <!-- Still frame at the player's playhead, full resolution, crop box applied -->
                ${configCard({ id: "panel-frame", title: `${uiIcon("camera")} Export Frame` }, /*html*/ `
                  <p class="ui-hint">
                    Saves the frame under the player's playhead as an image at full resolution. Pause or scrub the
                    player (or step frame by frame here) to pick it.
                  </p>
                  <div class="ui-stack">
                    <div>
                      <span class="ui-field-label">Frame</span>
                      <div class="ui-timeline-transport">
                        <button type="button" id="frame-step-prev" class="secondary outline ui-btn-sm" title="Previous frame" aria-label="Previous frame">${uiIcon("frame-prev")}</button>
                        <output id="frame-time" class="time-val time-val-primary">0:00.000</output>
                        <button type="button" id="frame-step-next" class="secondary outline ui-btn-sm" title="Next frame" aria-label="Next frame">${uiIcon("frame-next")}</button>
                      </div>
                      <small id="frame-crop-note" class="ui-hint" hidden>Uses the crop box from Crop / Frame.</small>
                    </div>
                    <div>
                      <span class="ui-field-label" id="frame-format-label">Format</span>
                      <div class="ui-segmented" role="radiogroup" aria-labelledby="frame-format-label">
                        <label class="ui-segmented-item">
                          <input type="radio" name="frame-format" value="png" checked />
                          <span>PNG</span>
                          <small>Lossless</small>
                        </label>
                        <label class="ui-segmented-item">
                          <input type="radio" name="frame-format" value="jpeg" />
                          <span>JPEG</span>
                          <small>Smallest</small>
                        </label>
                        <label class="ui-segmented-item">
                          <input type="radio" name="frame-format" value="webp" />
                          <span>WebP</span>
                          <small>Small, sharp</small>
                        </label>
                      </div>
                    </div>
                    ${uiRangeField({ id: "frame-quality", wrapperId: "frame-quality-field", label: "Quality", min: 50, max: 100, step: 1, value: 92, format: "{v}%", scale: ["Smaller", "Better"] })}
                    <div class="ui-toolbar ui-toolbar--compact">
                      <button type="button" id="frame-save-btn" class="secondary">${uiIcon("download")}Save frame</button>
                      <button type="button" id="frame-edit-btn" class="secondary outline" title="Opens the frame in the image editor, to crop, resize, remove the background and more">
                        ${uiIcon("image")}Open in image editor
                      </button>
                    </div>
                    <small id="frame-status" class="ui-hint" role="status"></small>
                  </div>
                `)}
            </form>
          </div>
          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
            ${outputFolderCard("video")}
            <div class="output-actions">
              <button type="submit" form="conversion-form" id="convert-btn" class="contrast">
                🚀 Convert & Process Video File
              </button>
              <button type="button" id="cancel-btn" class="secondary" style="display: none">🛑 Cancel Conversion</button>
              <div class="size-estimate">
                Estimated output: <strong id="size-estimate">—</strong>
                <small style="display: block; color: var(--pico-muted-color); margin-top: 0.15rem">
                  Rough estimate (bitrate × duration; accounts for crop, trim, resize & frame rate).
                </small>
              </div>
            </div>

            <div id="output-placeholder" class="output-shell">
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
                  d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z"
                />
              </svg>
              <p>Your processed video will appear here</p>
            </div>

            <section id="progress-section" style="display: none; margin-top: 2rem">
        <article>
          <h4 style="margin-bottom: 0.5rem; display: flex; justify-content: space-between">
            <span id="progress-title">🐰 Processing Video Sample...</span>
            <strong id="progress-percentage">0%</strong>
          </h4>
          <progress id="conversion-progress" value="0" max="100"></progress>
          <div
            style="display: flex; justify-content: space-between; font-size: 0.85rem; color: var(--pico-muted-color)"
          >
            <span id="progress-time-processed">Processed Time: 0s / 0s</span>
            <span id="progress-speed">Processing speed: Normal</span>
          </div>
        </article>
      </section>
            <section id="result-section" style="display: none; margin-top: 2rem">
        <!-- Processed output shown first; the original already lives in the input column -->
        <article class="result-card">
          <header class="card-header success">Processed Output</header>
          <div class="video-container">
            <video id="output-video" controls autoplay playsinline></video>
          </div>
        </article>

        <ins class="success-note">
          <h3>🎉 Success! Conversion Completed Successfully</h3>
          <p style="margin-bottom: 1rem; font-size: 0.95rem">
            Your media has been processed on-the-fly and packaged directly in your browser. No server uploads occurred.
          </p>

          <div class="grid" style="align-items: center; margin-bottom: 0">
            <div>
              <a
                href="#"
                id="download-anchor"
                download="mediabunny_result.mp4"
                class="button download-btn"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  stroke-width="2.5"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"
                  />
                </svg>
                <span id="download-anchor-label">Download Processed Video</span>
              </a>
              <span id="output-size-tag" class="output-size"
                >-</span
              >
            </div>
          </div>
          <ol id="section-results" class="section-results ui-stack" hidden></ol>
        </ins>
      </section>

            ${transcriptExportCard("video")}
            <div id="video-extra-exports" class="export-stack settings-stack"></div>

            ${consoleCard("clear-console-btn", "log-console")}
          </div>
        </div>`;

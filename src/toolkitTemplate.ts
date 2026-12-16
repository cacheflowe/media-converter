// Shared UI markup — single source of truth for both the standalone site
// (src/main.ts) and the web component (src/component.ts). Edit the markup here.
import { uiIcon } from "./uiKit";

/** "Enhance Voice" card, used by both the video and audio workspaces (IDs are `${prefix}-enhance-*`). */
const enhanceVoiceCard = (prefix: string) => /*html*/ `
<details class="config-card" id="panel-${prefix}-enhance">
                <summary class="card-header">🎙️ Enhance Voice</summary>
                <div class="config-card-body">
                  <fieldset>
                    <label for="${prefix}-enhance-enable">
                      <input type="checkbox" id="${prefix}-enhance-enable" />
                      Clean up and master a voiceover (re-encodes the audio)
                    </label>
                  </fieldset>
                  <div id="${prefix}-enhance-controls" style="display: none; padding-top: 0.5rem">
                    <fieldset>
                      <label for="${prefix}-enhance-neural" title="Resemble Enhance's denoiser, run in your browser (ONNX). Removes background noise and room tone without generating new audio.">
                        <input type="checkbox" id="${prefix}-enhance-neural" /> AI noise reduction (Resemble denoiser)
                      </label>
                      <select id="${prefix}-enhance-neural-mix" aria-label="AI noise reduction strength" disabled>
                        <option value="1">Full strength</option>
                        <option value="0.8" selected>Natural (80% wet)</option>
                        <option value="0.6">Light (60% wet)</option>
                      </select>
                      <small style="color: var(--pico-muted-color)">
                        Downloads a ~43 MB model on first use (then cached). Processes at 44.1 kHz and mixes to a
                        centered mono voice. Takes seconds with a GPU (WebGPU), about 2× the clip length without.
                      </small>
                    </fieldset>
                    <fieldset>
                      <label for="${prefix}-enhance-lowcut" title="High-pass at 80 Hz: removes desk rumble and plosive thumps">
                        <input type="checkbox" id="${prefix}-enhance-lowcut" checked /> Cut low rumble (80 Hz)
                      </label>
                      <label for="${prefix}-enhance-eq" title="Low shelf +2.5 dB at 150 Hz and high shelf +3 dB at 5 kHz">
                        <input type="checkbox" id="${prefix}-enhance-eq" checked /> Warmth &amp; presence EQ
                      </label>
                      <label for="${prefix}-enhance-compress" title="Evens out quiet and loud syllables (3:1)">
                        <input type="checkbox" id="${prefix}-enhance-compress" checked /> Compressor
                      </label>
                      <label for="${prefix}-enhance-gate" title="Gently lowers (up to 10 dB) very quiet noise between phrases">
                        <input type="checkbox" id="${prefix}-enhance-gate" checked /> Gentle noise gate
                      </label>
                    </fieldset>
                    <label for="${prefix}-enhance-loudness">Loudness (average)</label>
                    <select id="${prefix}-enhance-loudness" name="${prefix}-enhance-loudness">
                      <option value="-16">Podcast (about −16 dB)</option>
                      <option value="-14">Loud / streaming (about −14 dB)</option>
                      <option value="-20">Quiet (about −20 dB)</option>
                      <option value="off" selected>Don't change the level</option>
                    </select>
                    <small style="color: var(--pico-muted-color)">
                      Applied on conversion. Loudness is measured first, so this adds an extra pass.
                    </small>
                  </div>
                </div>
              </details>`;

const transcriptExportCard = (prefix: "audio" | "video") => /*html*/ `
<details class="config-card" id="panel-${prefix}-transcript">
  <summary class="card-header">📝 Export transcript (.txt / .vtt)</summary>
  <div class="config-card-body">
    <small>Transcribes the entire original ${prefix === "video" ? "soundtrack" : "audio"} in your browser with Whisper.
      Trims${prefix === "video" ? ", enhancements, added audio, and caption edits are" : " and enhancements are"} not applied.
      The model downloads on first use and is cached (Fast ~80 MB CPU / ~200 MB GPU;
      Accurate ~250 MB CPU / ~600 MB GPU).</small>
    <div class="grid">
      <div>
        <label for="${prefix}-transcript-model">Model</label>
        <select id="${prefix}-transcript-model">
          <option value="small" selected>Accurate (Whisper small)</option>
          <option value="base">Fast (Whisper base)</option>
        </select>
      </div>
      <div>
        <label for="${prefix}-transcript-language">Language</label>
        <select id="${prefix}-transcript-language">
          <option value="" selected>Detect</option>
          <option value="english">English</option>
          <option value="spanish">Spanish</option>
          <option value="french">French</option>
          <option value="german">German</option>
          <option value="italian">Italian</option>
          <option value="portuguese">Portuguese</option>
          <option value="dutch">Dutch</option>
          <option value="japanese">Japanese</option>
          <option value="korean">Korean</option>
          <option value="chinese">Chinese</option>
        </select>
      </div>
    </div>
    <label for="${prefix}-transcript-include-vtt">
      <input type="checkbox" id="${prefix}-transcript-include-vtt" /> Also generate timed subtitles (.vtt)
    </label>
    <button type="button" id="${prefix}-transcript-start" class="secondary">Transcribe</button>
    <button type="button" id="${prefix}-transcript-cancel" class="secondary outline" style="display: none">Cancel</button>
    <progress id="${prefix}-transcript-progress" max="1" style="display: none"></progress>
    <small id="${prefix}-transcript-status" role="status"></small>
    <a id="${prefix}-transcript-download" role="button" class="secondary outline" style="display: none" download>Download .txt</a>
    <a id="${prefix}-transcript-download-vtt" role="button" class="secondary outline" style="display: none" download>Download .vtt</a>
  </div>
</details>`;

export const TOOLKIT_MARKUP = /*html*/ `
<nav class="brand-nav">
      <ul>
        <li>
          <a href="#" id="home-link" class="home-link" title="Back to start"
            ><strong><code>&lt;media-converter&gt;</code></strong></a
          >
        </li>
      </ul>
      <ul>
        <li>
          <button id="theme-toggle" class="theme-toggle-btn" aria-label="Toggle theme">
            <!-- Moon Icon (Dark Mode active, click to light) -->
            <svg
              id="theme-icon-moon"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke-width="2"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z"
              />
            </svg>
            <!-- Sun Icon (Light Mode active, click to dark, hidden by default in JS) -->
            <svg
              id="theme-icon-sun"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke-width="2"
              stroke="currentColor"
              style="display: none"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 3v2.25M12 18.75V21M3 12h2.25M18.75 12H21M5.636 5.636l1.591 1.591M18.364 5.636l-1.591 1.591M5.636 18.364l1.591-1.591M18.364 18.364l-1.591-1.591M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z"
              />
            </svg>
          </button>
        </li>
      </ul>
    </nav>

    <main class="toolkit-main">
      <!-- Starting points: convert, capture, record, or organize media -->
      <div class="entry-grid">
      <div id="dropzone" role="button" tabindex="0">
        <div class="entry-intro">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="40"
          height="40"
          aria-hidden="true"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.5"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"
          />
        </svg>
          <div>
            <h3>Convert your media</h3>
            <p class="dropzone-hint">
              Drag &amp; drop media here, or click to select files from your device
            </p>
          </div>
        </div>
        <p id="dropzone-status" aria-busy="true"></p>
        <small class="supported-formats">
          <span><strong>Video:</strong> MP4, WebM, MOV (multiple files: batch convert or join)</span>
          <span><strong>Image:</strong> PNG, JPG, WebP, AVIF, HEIC/HEIF</span>
          <span><strong>Audio:</strong> MP3, WAV, M4A, FLAC, OGG</span>
        </small>
        <input type="file" id="video-file-input" accept="video/*,image/*,audio/*,.heic,.heif" multiple />
      </div>

      <!-- Screen capture: record a screen/window/tab straight into the video workspace -->
      <div id="screen-capture-bar" class="capture-card">
        <div class="entry-intro">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="40"
          height="40"
          aria-hidden="true"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.5"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25M3.75 15V5.25A2.25 2.25 0 016 3h12a2.25 2.25 0 012.25 2.25V15A2.25 2.25 0 0118 17.25H6A2.25 2.25 0 013.75 15z"
          />
          <circle cx="12" cy="10.125" r="2.25" fill="currentColor" stroke="none" />
        </svg>
          <div>
            <h3>Capture your screen</h3>
            <p class="capture-subtitle">Record or screenshot a screen, window, or tab, then edit it below</p>
          </div>
        </div>
        <button type="button" id="capture-open" class="secondary" aria-controls="capture-panel" aria-expanded="false">🎥 Start Screen Capture</button>
        <div id="capture-panel" class="screen-capture-panel" style="display: none">
        <div id="capture-options" class="capture-options screen-capture-options">
          <fieldset class="capture-settings-group">
            <legend>Audio sources</legend>
            <div class="capture-source-options">
              <label><input type="checkbox" id="capture-system-audio" checked /> Tab / system audio</label>
              <label><input type="checkbox" id="capture-mic" /> Microphone</label>
              <div id="capture-mic-row" class="screen-mic-device">
                <div class="capture-field">
                  <label for="capture-mic-device">Microphone device</label>
                  <select id="capture-mic-device"></select>
                </div>
                <div class="capture-meter" title="Microphone level"><span id="capture-mic-level"></span></div>
              </div>
            </div>
          </fieldset>
          <fieldset class="capture-settings-group">
            <legend>Webcam overlay</legend>
            <label title="Picture-in-picture: your webcam in a corner of the screen recording"><input type="checkbox" id="capture-cam" /> Add webcam to recording</label>
            <div id="capture-cam-row" class="screen-cam-device">
              <div class="capture-field">
                <label for="capture-cam-device">Camera device</label>
                <select id="capture-cam-device"></select>
              </div>
              <div class="capture-field-grid">
                <div class="capture-field">
                  <label for="capture-cam-corner">Position</label>
                  <select id="capture-cam-corner" aria-label="Webcam position" disabled>
                    <option value="bottom-right" selected>Bottom right</option>
                    <option value="bottom-left">Bottom left</option>
                    <option value="top-right">Top right</option>
                    <option value="top-left">Top left</option>
                  </select>
                </div>
                <div class="capture-field">
                  <label for="capture-cam-size">Size</label>
                  <select id="capture-cam-size" aria-label="Webcam size" disabled>
                    <option value="small">Small</option>
                    <option value="medium" selected>Medium</option>
                    <option value="large">Large</option>
                  </select>
                </div>
              </div>
              <!-- The hidden video supplies the webcam frames for the layout preview. -->
              <video id="capture-cam-preview" class="capture-cam-source" muted playsinline></video>
              <canvas
                id="capture-layout-preview"
                class="capture-layout-preview"
                width="640"
                height="360"
                aria-label="Webcam overlay preview"
                title="Layout preview: where the webcam will sit in the recording. Take a screenshot to preview it over your real screen."
              ></canvas>
            </div>
          </fieldset>
          <fieldset class="capture-settings-group">
            <legend>Recording quality</legend>
            <div class="capture-field-grid">
              <div class="capture-field">
                <label for="capture-fps">Frame rate</label>
                <select id="capture-fps" aria-label="Capture frame rate">
                  <option value="30" selected>30 fps</option>
                  <option value="60">60 fps</option>
                </select>
              </div>
              <div class="capture-field">
                <label for="capture-quality">Quality</label>
                <select id="capture-quality" aria-label="Capture quality" title="Video bitrate. Quality presets scale with the captured resolution; fixed rates don't.">
                  <optgroup label="Scales with resolution">
                    <option value="low">Low quality</option>
                    <option value="medium">Medium quality</option>
                    <option value="high" selected>High quality</option>
                    <option value="very-high">Very high quality</option>
                  </optgroup>
                  <optgroup label="Fixed bitrate">
                    <option value="2">2 Mbps</option>
                    <option value="5">5 Mbps</option>
                    <option value="10">10 Mbps</option>
                    <option value="20">20 Mbps</option>
                  </optgroup>
                </select>
              </div>
            </div>
          </fieldset>
        </div>
        <div class="screen-record-actions">
          <button type="button" id="capture-start" class="secondary">🎥 Start Recording</button>
          <button type="button" id="capture-audio" class="secondary outline" title="Record tab/system audio (and mic if checked) to the audio editor">🎧 Record Audio Only</button>
          <button type="button" id="capture-stop" class="contrast" style="display: none">⏹ Stop Recording</button>
          <!-- While recording with the webcam: a small copy of the frames being recorded -->
          <canvas id="capture-live-preview" class="capture-layout-preview" style="display: none" title="What's being recorded"></canvas>
        </div>
        <div id="capture-shot" class="capture-shot screen-shot-actions">
          <button type="button" id="capture-screenshot" class="secondary outline">📸 Screenshot</button>
          <div class="capture-field">
            <label for="capture-shot-delay">Screenshot delay</label>
            <select id="capture-shot-delay" title="Wait before grabbing, e.g. to open a menu">
              <option value="0" selected>Now</option>
              <option value="3">In 3 s</option>
              <option value="5">In 5 s</option>
            </select>
          </div>
        </div>
        </div>
        <div id="capture-status" class="capture-status" aria-live="polite"></div>
      </div>

      <!-- Camera recording (src/cameraCapture.ts): just you and the camera, no screen. Also works on phones. -->
      <div id="camera-capture-bar" class="capture-card">
        <div class="entry-intro">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="40"
            height="40"
            aria-hidden="true"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z"
            />
          </svg>
          <div>
            <h3>Record your camera</h3>
            <p class="capture-subtitle">Talk to the camera (no screen), in its own framing or cropped to portrait, then edit it below</p>
          </div>
        </div>
        <button type="button" id="camera-open" class="secondary">📷 Open Camera</button>
        <div id="camera-panel" class="camera-panel" style="display: none">
          <!-- The live camera, cropped by CSS to the framing the recording will use -->
          <div id="camera-stage" class="camera-stage">
            <video id="camera-preview" muted playsinline autoplay aria-label="Camera preview"></video>
            <video id="camera-secondary-preview" muted playsinline autoplay hidden aria-label="Second camera preview"></video>
            <span id="camera-rec-badge" class="camera-rec-badge" style="display: none">● REC</span>
          </div>
          <div id="camera-options" class="capture-options">
            <select id="camera-layout" aria-label="Camera layout">
              <option value="single">One camera</option>
              <option value="pip">Two cameras: picture-in-picture</option>
              <option value="split">Two cameras: split screen</option>
            </select>
            <span class="capture-device-row">
              <span class="capture-device-label">📷</span>
              <select id="camera-device" aria-label="Main camera"></select>
            </span>
            <span id="camera-secondary-row" class="capture-device-row" hidden>
              <span class="capture-device-label">📷</span>
              <select id="camera-secondary-device" aria-label="Second camera"></select>
            </span>
            <select id="camera-framing" aria-label="Framing" title="Crop the recording">
              <option value="original" selected>Camera's framing</option>
              <option value="portrait">Portrait 9:16</option>
              <option value="square">Square 1:1</option>
            </select>
            <label><input type="checkbox" id="camera-mic" checked /> Microphone</label>
            <span id="camera-mic-row" class="capture-device-row">
              <span class="capture-device-label">🎤</span>
              <select id="camera-mic-device" aria-label="Microphone"></select>
              <span class="capture-meter" title="Microphone level"><span id="camera-mic-level"></span></span>
            </span>
          </div>
          <small class="capture-subtitle">Two cameras require compatible hardware and browser support; iPhone browsers may only allow one at a time. Choose the main and second camera after opening.</small>
          <div class="ui-toolbar">
            <button type="button" id="camera-start" class="secondary">⏺ Start Recording</button>
            <button type="button" id="camera-stop" class="contrast" style="display: none">⏹ Stop Recording</button>
            <button type="button" id="camera-close" class="secondary outline">Close Camera</button>
          </div>
        </div>
        <div id="camera-status" class="capture-status" aria-live="polite"></div>
      </div>
      <div class="capture-card" role="region" aria-labelledby="organizer-entry-title">
        <div class="entry-intro">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="40"
            height="40"
            aria-hidden="true"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm5 7h8m-3-3l3 3-3 3"
            />
          </svg>
          <div>
            <h3 id="organizer-entry-title">Organize your files</h3>
            <p class="capture-subtitle">Sort files into projects or copy audio samples without changing the originals. Requires desktop Chrome or Edge.</p>
          </div>
        </div>
        <button type="button" id="organizer-open" class="secondary">Organize files</button>
      </div>
      </div>

      <section id="feature-overview" class="feature-overview" aria-labelledby="feature-overview-title">
        <h2 id="feature-overview-title">What you can do</h2>
        <p>Process media locally in your browser. AI models download on first use; some features depend on browser or device support.</p>
        <ul class="feature-list">
          <li><strong>Video</strong> Convert, trim and join sections, crop, rotate, resize, change speed, and export GIFs.</li>
          <li><strong>Images</strong> Convert formats, rotate, crop, resize, redact, and copy a lightweight Base64 PNG.</li>
          <li><strong>Audio</strong> Convert and trim audio, extract a soundtrack, and clean up or enhance voices.</li>
          <li><strong>Audio for video</strong> Add or mix audio, record narration, and adjust timing, volume, and fades.</li>
          <li><strong>Transcripts &amp; captions</strong> Transcribe speech to text or VTT; edit, download, or burn captions into video.</li>
          <li><strong>AI tools</strong> Upscale images and video, interpolate video frames, and reduce voice noise.</li>
          <li><strong>Batch &amp; join</strong> Convert multiple images or videos, download a ZIP, or join video clips.</li>
          <li><strong>Capture &amp; organize</strong> Record your screen or camera, take screenshots, or sort files into project folders.</li>
        </ul>
      </section>

      <!-- Loaded media: 3-column workflow (info | settings | output) -->
      <section id="loaded-file-section" style="display: none">
        <section id="organizer-workspace" style="display: none" aria-labelledby="organizer-title">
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
              <details class="config-card">
                <summary class="card-header">Recent transfers (this session)</summary>
                <div class="config-card-body">
                  <ol id="organizer-history" class="organizer-history"></ol>
                  <small class="ui-hint">Last 10 completed transfers. Use Undo (Ctrl/Cmd+Z) to reverse recent moves or copies in this session.</small>
                </div>
              </details>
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
        </section>

        <div id="video-workspace" class="workshop-layout">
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
            </article>
          </div>
          <!-- Column 2: conversion settings -->
          <div class="workshop-main">
            <h3 class="column-heading"><span class="column-step">2</span>Edit & Configure</h3>
            <!-- Settings & Form Options Block -->
            <form id="conversion-form" class="settings-stack" style="margin-bottom: 0">
                <details class="config-card" id="panel-trim">
                  <summary class="card-header">✂️ Time Crop & Trim</summary>
                  <div class="config-card-body">
                  <fieldset>
                    <label for="enable-trim">
                      <input type="checkbox" id="enable-trim" name="enable-trim" />
                      Enable Trimming / Time Crop
                    </label>
                  </fieldset>

                  <div id="trim-controls-group" style="display: none; padding-top: 0.5rem">
                    <!-- Phone-only copy of the player, so the frame under the handles is visible without scrolling up -->
                    <div class="trim-mobile-preview">
                      <canvas id="trim-mobile-canvas" aria-label="Frame at the trim handles"></canvas>
                    </div>
                    <div class="slider-group" style="margin-bottom: 0.5rem">
                      <div
                        style="
                          display: flex;
                          justify-content: space-between;
                          align-items: center;
                          margin-bottom: 0.5rem;
                        "
                      >
                        <span style="font-weight: 500; font-size: 0.9rem">Cut / Clip Window Range:</span>
                        <span class="time-val">
                          <span id="trim-start-val" style="font-weight: bold; color: var(--primary-color)">0.00s</span>
                          to
                          <span id="trim-end-val" style="font-weight: bold; color: var(--primary-color)">10.00s</span>
                        </span>
                      </div>

                      <div class="range-slider-wrapper">
                        <div class="trim-visualizer">
                          <div class="trim-selection" id="trim-selection-bar"></div>
                        </div>
                        <input
                          type="range"
                          id="trim-start"
                          class="range-slider-input"
                          name="trim-start"
                          min="0"
                          max="100"
                          step="0.01"
                          value="0"
                          style="z-index: 3"
                        />
                        <input
                          type="range"
                          id="trim-end"
                          class="range-slider-input"
                          name="trim-end"
                          min="0"
                          max="100"
                          step="0.01"
                          value="100"
                          style="z-index: 2"
                        />
                      </div>

                      <small
                        style="
                          display: block;
                          color: var(--pico-muted-color);
                          text-align: center;
                          margin-top: 0.25rem;
                          font-size: 0.75rem;
                        "
                      >
                        💡 Drag the left/right handles to set your trimming window; press anywhere else on the bar
                        to scrub the video without moving them. Hold <kbd>Shift</kbd> while dragging for
                        frame-by-frame precision (on a touch screen, drag down, then slide sideways). Use
                        <b>Start here</b> / <b>End here</b> to snap a handle to the player position.
                      </small>
                    </div>

                    <div class="trim-sections">
                      <div class="trim-sections-header">
                        <span style="font-weight: 500; font-size: 0.9rem">Sections</span>
                        <span>Output length: <span class="time-val" id="trim-total">0.00s</span></span>
                      </div>
                      <ol id="trim-section-list" class="trim-section-list"></ol>
                      <button type="button" id="trim-add-section" class="secondary outline">+ Add Section</button>
                      <small class="ui-hint">
                        Click a section to edit it with the handles. Multiple sections are joined in time order;
                        new sections start at the player's current position.
                      </small>
                    </div>
                  </div>
                
                  </div>
                </details>

                <!-- Spatial crop / framing -->
                <details class="config-card" id="panel-crop">
                  <summary class="card-header">🔲 Crop / Frame</summary>
                  <div class="config-card-body">
                    <fieldset>
                      <label for="enable-crop-video">
                        <input type="checkbox" id="enable-crop-video" name="enable-crop-video" />
                        Enable Frame Cropping
                      </label>
                    </fieldset>

                    <div id="crop-controls-group" style="display: none; padding-top: 0.5rem">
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
                </details>

                <!-- Box 2: Aspect and Dimension Resizing -->
                <details class="config-card" id="panel-upscale">
                  <summary class="card-header">✨ AI Upscale (2x)</summary>
                  <div class="config-card-body">
                  <fieldset>
                    <label for="enable-upscale">
                      <input type="checkbox" id="enable-upscale" name="enable-upscale" />
                      Enable AI Upscale
                    </label>
                  </fieldset>
                  <label for="upscale-model">Model</label>
                  <select id="upscale-model" name="upscale-model">
                    <option value="fast" selected>Fast — Real-ESRGAN general v3 (5 MB download)</option>
                    <option value="quality">Quality — Real-ESRGAN x2plus (67 MB download, much slower)</option>
                  </select>
                  <small id="upscale-status" style="display: block; color: var(--pico-muted-color)"
                    >Every frame is upscaled locally on your GPU, so expect this to run well below real time.
                    Applied after crop and before resize.</small
                  >
                  </div>
                </details>

                <details class="config-card" id="panel-resize">
                  <summary class="card-header">📐 Resolution & Aspect Ratio Resize</summary>
                  <div class="config-card-body">
                  <fieldset>
                    <label for="enable-resize">
                      <input type="checkbox" id="enable-resize" name="enable-resize" />
                      Enable Video Resizing
                    </label>
                  </fieldset>

                  <div id="resize-controls-group" style="display: none; padding-top: 0.5rem">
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
                        <label for="resize-width">Width (px)</label>
                        <input
                          type="number"
                          id="resize-width"
                          name="resize-width"
                          min="16"
                          placeholder="Original Width"
                        />
                      </div>
                      <div>
                        <label for="resize-height">Height (px)</label>
                        <input
                          type="number"
                          id="resize-height"
                          name="resize-height"
                          min="16"
                          placeholder="Original Height"
                        />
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
                </details>

                <details class="config-card" id="panel-codec">
                  <summary class="card-header">💿 Output Format & Codec</summary>
                  <div class="config-card-body">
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
                  </div>
                </details>

                <details class="config-card" id="panel-compression">
                  <summary class="card-header">🗜️ Compression & Quality</summary>
                  <div class="config-card-body">
                    <div class="slider-group" style="margin-bottom: 0">
                      <label for="out-quality" style="display: block; margin-bottom: 0.5rem">
                        Video Compression (Subjective Quality):
                      </label>
                      <div class="quality-readout">
                        <span>
                          <span class="time-val time-val-primary" id="out-quality-val">Medium</span>
                          <span id="out-quality-rate" class="quality-rate">~3.5 Mbps</span>
                        </span>
                        <span
                          id="quality-help"
                          style="font-size: 0.8rem; display: block; color: var(--pico-muted-color); margin-top: 0.25rem"
                        >
                          Balanced bitrate and visual fidelity for typical social/web sharing.
                        </span>
                      </div>
                      <input type="range" id="out-quality" name="out-quality" min="1" max="5" value="3" step="1" />

                      <!-- Custom Bitrate Override Option -->
                      <div
                        style="
                          margin-top: 1rem;
                          border-top: 1px dashed var(--pico-muted-border-color);
                          padding-top: 0.75rem;
                        "
                      >
                        <label for="use-custom-bitrate">
                          <input type="checkbox" id="use-custom-bitrate" name="use-custom-bitrate" />
                          🔧 Use Explicit Target Bitrate Override
                        </label>
                        <div id="custom-bitrate-group" style="display: none; margin-top: 0.6rem">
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
                </details>

                <details class="config-card" id="panel-rotation">
                  <summary class="card-header">🔄 Rotation</summary>
                  <div class="config-card-body">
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
                  </div>
                </details>

                <details class="config-card" id="panel-rife">
                  <summary class="card-header">✨ AI Frame Interpolation (RIFE)</summary>
                  <div class="config-card-body">
                  <fieldset>
                    <label for="enable-rife">
                      <input type="checkbox" id="enable-rife" name="enable-rife" />
                      Enable AI frame interpolation
                    </label>
                  </fieldset>
                  <div id="rife-controls-group" style="display: none">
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
                </details>

                <details class="config-card" id="panel-resample">
                  <summary class="card-header">⏩ Speed & Frame Rate</summary>
                  <div class="config-card-body">
                    <label for="enable-speed">
                      <input type="checkbox" id="enable-speed" name="enable-speed" />
                      ⏩ Change Speed / Time-lapse
                    </label>
                    <div id="speed-controls-group" style="display: none; margin: 0.6rem 0 1rem">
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

                    <label for="enable-fps">
                      <input type="checkbox" id="enable-fps" name="enable-fps" />
                      ⏱️ Resample / Normalize Frame Rate (FPS)
                    </label>
                    <div id="fps-controls-group" style="display: none; margin-top: 0.6rem">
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
                </details>

                <details class="config-card" id="panel-video-audio">
                  <summary class="card-header">🎵 Add Audio</summary>
                  <div class="config-card-body">
                    <fieldset id="video-audio-fields">
                      <label for="video-audio-file">Import an audio file</label>
                      <input type="file" id="video-audio-file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.opus,.aac,.weba" />
                      <p id="video-audio-name" class="ui-hint"></p>
                      <div id="video-audio-controls" hidden>
                        <label><input type="checkbox" id="video-audio-enable" /> Use added audio</label>
                        <label for="video-audio-mode">Combine with video audio</label>
                        <select id="video-audio-mode">
                          <option value="replace">Replace original audio</option>
                          <option value="mix">Mix with original audio</option>
                        </select>
                        <label id="video-audio-original-row" for="video-audio-original-volume" hidden>
                          Original volume <output id="video-audio-original-value" for="video-audio-original-volume">100%</output>
                          <input type="range" id="video-audio-original-volume" min="0" max="100" value="100" />
                        </label>
                        <label for="video-audio-added-volume">
                          Added audio volume <output id="video-audio-added-value" for="video-audio-added-volume">100%</output>
                          <input type="range" id="video-audio-added-volume" min="0" max="100" value="100" />
                        </label>
                        <div class="audio-mix-grid">
                          <label for="video-audio-trim-start">Audio trim start (s)
                            <input type="number" id="video-audio-trim-start" min="0" step="any" value="0" />
                          </label>
                          <label for="video-audio-trim-end">Audio trim end (s)
                            <input type="number" id="video-audio-trim-end" min="0" step="any" />
                          </label>
                          <label for="video-audio-offset">Start in edited video (s)
                            <input type="number" id="video-audio-offset" min="0" step="any" value="0" />
                          </label>
                          <label for="video-audio-fade-in">Fade in (s)
                            <input type="number" id="video-audio-fade-in" min="0" step="any" value="0" />
                          </label>
                          <label for="video-audio-fade-out">Fade out (s)
                            <input type="number" id="video-audio-fade-out" min="0" step="any" value="0" />
                          </label>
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
                      <p id="video-narration-status" class="ui-hint" role="status" aria-live="polite"></p>
                      <div id="video-narration-preview" class="audio-mix-preview"></div>
                    </div>
                    <button type="button" id="video-audio-cancel" class="outline secondary" hidden>Cancel audio preparation</button>
                    <p id="video-audio-status" class="ui-hint" role="status" aria-live="polite"></p>
                    <div id="video-audio-preview" class="audio-mix-preview"></div>
                  </div>
                </details>

                <!-- Box 4: Audio Track Handling -->
                <details class="config-card" id="panel-audio">
                  <summary class="card-header">🔊 Audio Stream Handlers</summary>
                  <div class="config-card-body">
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
                
                  </div>
                </details>

                ${enhanceVoiceCard("video")}

                <!-- Speech-to-text captions (src/captionPanel.ts): transcribe, export subtitles, burn in -->
                <details class="config-card" id="panel-captions">
                  <summary class="card-header">💬 Captions</summary>
                  <div class="config-card-body">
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
                    <div class="grid" style="margin-bottom: 0.25rem">
                      <div>
                        <label for="caption-model">Model</label>
                        <select id="caption-model">
                          <option value="small" selected>Accurate (Whisper small)</option>
                          <option value="base">Fast (Whisper base)</option>
                        </select>
                      </div>
                      <div>
                        <label for="caption-language">Language</label>
                        <select id="caption-language">
                          <option value="" selected>Detect</option>
                          <option value="english">English</option>
                          <option value="spanish">Spanish</option>
                          <option value="french">French</option>
                          <option value="german">German</option>
                          <option value="italian">Italian</option>
                          <option value="portuguese">Portuguese</option>
                          <option value="dutch">Dutch</option>
                          <option value="japanese">Japanese</option>
                          <option value="korean">Korean</option>
                          <option value="chinese">Chinese</option>
                        </select>
                      </div>
                    </div>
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
                      <fieldset>
                        <label for="caption-burn">
                          <input type="checkbox" id="caption-burn" checked />
                          Burn captions into the video (shown on the player)
                        </label>
                      </fieldset>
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
                      <div class="caption-edit-toolbar">
                        <button type="button" id="caption-add" class="secondary outline" title="Add a caption at the playhead">➕ Add at playhead</button>
                        <button type="button" id="caption-undo" class="secondary outline" title="Undo (Ctrl+Z)" disabled>↶ Undo</button>
                        <button type="button" id="caption-reset" class="secondary outline" title="Discard edits and regroup the transcript" disabled>Reset</button>
                        <span class="caption-shift" title="Move every caption earlier or later, if they lead or lag the speech">
                          Shift all
                          <button type="button" id="caption-shift-earlier" class="secondary outline" title="All captions 0.05 s earlier">◀</button>
                          <span id="caption-shift-value">0.00 s</span>
                          <button type="button" id="caption-shift-later" class="secondary outline" title="All captions 0.05 s later">▶</button>
                        </span>
                      </div>
                      <ol id="caption-list" class="caption-list"></ol>
                      <small style="color: var(--pico-muted-color); display: block; margin-top: 0.35rem">
                        Click a caption to jump there and edit it. Edits keep the word timing, so the highlight stays in sync.
                      </small>
                    </div>
                  </div>
                </details>

                <!-- Extract just the audio track, as a download or straight into the audio editor -->
                <details class="config-card" id="panel-extract-audio">
                  <summary class="card-header">🎵 Extract Audio</summary>
                  <div class="config-card-body">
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
                  </div>
                </details>

                <!-- Animated GIF export: honors trim, crop and speed from the panels above -->
                <details class="config-card" id="panel-gif">
                  <summary class="card-header">🎞️ Export as GIF</summary>
                  <div class="config-card-body">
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
                        <label for="gif-width">Width (px)</label>
                        <input type="number" id="gif-width" min="1" max="1920" step="1" value="480" />
                      </div>
                      <div>
                        <label for="gif-height">Height (px)</label>
                        <input type="number" id="gif-height" min="1" max="1920" step="1" placeholder="auto" />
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
                    <label for="gif-budget">Size budget (MB, 0 = none)</label>
                    <input type="number" id="gif-budget" min="0" max="100" step="0.1" value="0" />
                    <label for="gif-tolerance">
                      Change tolerance: <span id="gif-tolerance-val">8</span>
                      <input type="range" id="gif-tolerance" min="0" max="40" step="1" value="8" />
                    </label>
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
                  </div>
                </details>
            </form>
          </div>
          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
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
                <span>Download Processed Video</span>
              </a>
              <span id="output-size-tag" class="output-size"
                >-</span
              >
            </div>
          </div>
        </ins>
      </section>

            ${transcriptExportCard("video")}
            <div id="video-extra-exports" class="export-stack settings-stack"></div>

            <details class="config-card log-section">
              <summary class="card-header">🔍 System Console & Transcoding logs (verbose)</summary>
              <div class="config-card-body">
                <div style="position: relative">
                  <button
                    id="clear-console-btn"
                    class="outline secondary"
                    style="position: absolute; right: 10px; top: 10px; font-size: 0.7rem; padding: 4px 10px; margin: 0; width: auto"
                  >
                    Clear Log
                  </button>
                  <pre id="log-console">System diagnostic logger initialized. Waiting for media file drop...</pre>
                </div>
              </div>
            </details>
          </div>
        </div>

        <div id="image-workspace" class="workshop-layout" style="display: none">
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
                </div>
              </div>
              <small class="ui-hint" style="text-align: center; margin-top: 0.5rem">
                Enable Crop or Redaction to activate a tool. Drag crop corners directly on the preview, or paint
                redactions over sensitive areas.
              </small>
            </article>

            <article class="info-card">
              <header class="card-header">
                Image Attributes
              </header>
              <div class="meta-grid">
                <div class="meta-item">
                  <span class="meta-label">File Name</span>
                  <span id="img-meta-name" style="word-break: break-all; font-weight: 500">-</span>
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
            </article>
          </div>
          <!-- Column 2: image settings -->
          <div class="workshop-main">
            <h3 class="column-heading"><span class="column-step">2</span>Edit & Configure</h3>
            <form id="image-form" class="settings-stack" style="margin-bottom: 0">
              <details class="config-card" id="panel-img-rotation">
                <summary class="card-header">🔄 Rotate Image</summary>
                <div class="config-card-body">
                  <label for="img-rotation">Rotation clockwise</label>
                  <select id="img-rotation">
                    <option value="0" selected>None</option>
                    <option value="90">90°</option>
                    <option value="180">180°</option>
                    <option value="270">270°</option>
                  </select>
                  <small>Rotation happens before crop and resize. Quarter turns swap the output width and height.</small>
                </div>
              </details>
              <details class="config-card" id="panel-img-crop">
                  <summary class="card-header">✂️ Crop Region</summary>
                  <div class="config-card-body">
                  <fieldset>
                  <label for="img-enable-crop">
                    <input type="checkbox" id="img-enable-crop" checked />
                    Enable Crop
                  </label>
                </fieldset>
                <div class="grid" style="margin-bottom: 0.5rem">
                  <div>
                    <label for="img-crop-x">X</label>
                    <input type="number" id="img-crop-x" min="0" value="0" />
                  </div>
                  <div>
                    <label for="img-crop-y">Y</label>
                    <input type="number" id="img-crop-y" min="0" value="0" />
                  </div>
                </div>
                <div class="grid" style="margin-bottom: 0.5rem">
                  <div>
                    <label for="img-crop-width">Crop Width</label>
                    <input type="number" id="img-crop-width" min="1" value="1" />
                  </div>
                  <div>
                    <label for="img-crop-height">Crop Height</label>
                    <input type="number" id="img-crop-height" min="1" value="1" />
                  </div>
                </div>
                <div class="grid" style="margin-bottom: 0">
                  <button type="button" id="img-crop-full" class="secondary">Use Full Image</button>
                  <button type="button" id="img-crop-square" class="secondary">Centered Square</button>
                </div>
              
                  </div>
                </details>

              <details class="config-card" id="panel-img-upscale">
                  <summary class="card-header">✨ AI Upscale (2x)</summary>
                  <div class="config-card-body">
                  <fieldset>
                  <label for="img-enable-upscale">
                    <input type="checkbox" id="img-enable-upscale" />
                    Enable AI Upscale
                  </label>
                </fieldset>
                <label for="img-upscale-model">Model</label>
                <select id="img-upscale-model">
                  <option value="quality" selected>Quality — Real-ESRGAN x2plus (67 MB download)</option>
                  <option value="fast">Fast — Real-ESRGAN general v3 (5 MB download)</option>
                </select>
                <small id="img-upscale-status" style="display: block; color: var(--pico-muted-color)"
                  >Runs locally in your browser. The model downloads once on first use and is cached.</small
                >
                  </div>
                </details>

              <details class="config-card" id="panel-img-bg-remove">
                  <summary class="card-header">${uiIcon("bg-remove")} Remove Background (AI)</summary>
                  <div class="config-card-body">
                  <label class="ui-switch" for="img-enable-bg-remove">
                    <input type="checkbox" role="switch" id="img-enable-bg-remove" /> Remove background
                  </label>
                  <label for="img-bg-remove-model">Model</label>
                  <select id="img-bg-remove-model">
                    <option value="quality" selected>Quality — ORMBG (objects, portraits &amp; fine edges)</option>
                    <option value="fast">Fast — MODNet (lightweight, best for portraits)</option>
                  </select>
                  <label for="img-bg-remove-fill">Background fill</label>
                  <select id="img-bg-remove-fill">
                    <option value="transparent" selected>Transparent</option>
                    <option value="white">Solid white</option>
                    <option value="black">Solid black</option>
                    <option value="custom">Custom color…</option>
                  </select>
                  <div id="img-bg-remove-color-wrap" hidden>
                    <label for="img-bg-remove-color">Fill color</label>
                    <input type="color" id="img-bg-remove-color" value="#ffffff" />
                  </div>
                  <p id="img-bg-remove-jpeg-warn" class="ui-callout ui-callout--warn" hidden>
                    JPEG does not support transparency. Switch Output Format to PNG, WebP, or AVIF — or choose a solid background fill above.
                  </p>
                  <small id="img-bg-remove-status" class="ui-hint">Runs locally in your browser. The model downloads once on first use and is cached.</small>
                  </div>
                </details>

              <details class="config-card" id="panel-img-resize">
                  <summary class="card-header">📐 Output Resize</summary>
                  <div class="config-card-body">
                  <fieldset>
                  <label for="img-enable-resize">
                    <input type="checkbox" id="img-enable-resize" />
                    Enable Resize
                  </label>
                </fieldset>
                <div class="grid" style="margin-bottom: 0.5rem">
                  <div>
                    <label for="img-out-width">Output Width</label>
                    <input type="number" id="img-out-width" min="1" value="1" />
                  </div>
                  <div>
                    <label for="img-out-height">Output Height</label>
                    <input type="number" id="img-out-height" min="1" value="1" />
                  </div>
                </div>
                <div class="grid" style="margin-bottom: 0.5rem">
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
                <small id="img-resize-status" style="display: block; color: var(--pico-muted-color)"></small>

                  </div>
                </details>

              <details class="config-card" id="panel-img-redact">
                  <summary class="card-header">🙈 Redaction Brush</summary>
                  <div class="config-card-body">
                  <fieldset>
                  <label for="img-enable-blur">
                    <input type="checkbox" id="img-enable-blur" checked />
                    Enable Redaction Mask Painting
                  </label>
                </fieldset>
                <div class="grid" style="margin-bottom: 0.5rem">
                  <div>
                    <label for="img-redaction-mode">Redaction Effect</label>
                    <select id="img-redaction-mode">
                      <option value="blur" selected>Blur</option>
                      <option value="pixelate">Pixelate</option>
                      <option value="black">Solid Black</option>
                    </select>
                  </div>
                  <div>
                    <label for="img-brush-size">Brush Size (px)</label>
                    <input type="range" id="img-brush-size" min="8" max="180" value="40" step="1" />
                  </div>
                  <div>
                    <label for="img-blur-strength">Effect Strength</label>
                    <input type="range" id="img-blur-strength" min="2" max="100" value="4" step="0.25" />
                  </div>
                </div>
                <div class="grid" style="margin-bottom: 0">
                  <label for="img-erase-mode" style="align-self: center; margin-bottom: 0">
                    <input type="checkbox" id="img-erase-mode" />
                    Erase Mask Mode
                  </label>
                  <button type="button" id="img-clear-mask" class="secondary">Clear Blur Mask</button>
                </div>
              
                  </div>
                </details>

              <details class="config-card" id="panel-img-format">
                  <summary class="card-header">💾 Format & Compression</summary>
                  <div class="config-card-body">
                  <div class="grid" style="margin-bottom: 0.5rem">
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
                    <label for="img-quality">Compression Quality</label>
                    <input type="range" id="img-quality" min="0.1" max="1" value="0.86" step="0.01" />
                    <small id="img-quality-label">0.86</small>
                  </div>
                </div>

                  </div>
                </details>

              <details class="config-card" id="panel-img-base64">
                  <summary class="card-header">📋 Lightweight Base64 PNG</summary>
                  <div class="config-card-body">
                  <p style="margin-top: 0; font-size: 0.85rem; color: var(--pico-muted-color)">
                    Quantizes the current crop/redaction/resize result to an indexed-color PNG and copies
                    the base64 data URI to your clipboard — paste it directly into markdown
                    (<code>![](data:image/png;base64,...)</code>) or an &lt;img src&gt; attribute.
                  </p>
                  <div class="grid" style="margin-bottom: 0.5rem">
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

                  <button type="button" id="image-copy-base64-btn" class="secondary" style="width: 100%">
                    📋 Convert & Copy to Clipboard
                  </button>
                  <small id="image-copy-base64-status" style="display: block; margin-top: 0.4rem"></small>

                  <div id="image-base64-preview-wrap" style="display: none; margin-top: 0.75rem">
                    <img
                      id="image-base64-preview"
                      alt="Quantized PNG preview"
                      style="
                        max-width: 100%;
                        display: block;
                        margin: 0 auto;
                        border: 1px solid var(--pico-muted-border-color);
                        border-radius: 4px;
                        background: repeating-conic-gradient(#8883 0% 25%, transparent 0% 50%) 50% / 20px 20px;
                      "
                    />
                    <label for="image-base64-output" style="margin-top: 0.6rem">Base64 data URI</label>
                    <textarea
                      id="image-base64-output"
                      readonly
                      rows="4"
                      style="font-family: ui-monospace, Consolas, monospace; font-size: 0.7rem; resize: vertical"
                    ></textarea>
                  </div>

                  </div>
                </details>

            </form>
          </div>
          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
            <div class="output-actions">
              <button type="submit" form="image-form" id="image-process-btn" class="contrast">
                🖼️ Process & Export Image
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

            <section id="image-result-section" style="display: none; margin-top: 2rem">
        <!-- Processed image shown first; the original already lives in the input column -->
        <article class="result-card">
          <header class="card-header success">Processed Image</header>
          <img id="image-output-preview" alt="Processed image" style="width: 100%; height: auto; display: block" />
        </article>

        <ins class="success-note">
          <h3>🎉 Image Ready</h3>
          <p style="margin-bottom: 1rem; font-size: 0.95rem">
            Your image was cropped, redacted, scaled, and re-encoded directly in browser memory.
          </p>
          <div class="grid" style="align-items: center; margin-bottom: 0">
            <div>
              <a
                href="#"
                id="image-download-anchor"
                download="processed-image.jpg"
                class="button download-btn"
              >
                Download Processed Image
              </a>
              <span
                id="image-output-size-tag" class="output-size"
                >-</span
              >
            </div>
          </div>
        </ins>
      </section>

            <details class="config-card log-section">
              <summary class="card-header">🔍 System Console & Transcoding logs (verbose)</summary>
              <div class="config-card-body">
                <div style="position: relative">
                  <button
                    id="clear-console-btn-img"
                    class="outline secondary"
                    style="position: absolute; right: 10px; top: 10px; font-size: 0.7rem; padding: 4px 10px; margin: 0; width: auto"
                  >
                    Clear Log
                  </button>
                  <pre id="log-console-img">System diagnostic logger initialized. Waiting for media file drop...</pre>
                </div>
              </div>
            </details>
          </div>
        </div>

        <div id="audio-workspace" class="workshop-layout" style="display: none">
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
            </article>
          </div>

          <!-- Column 2: audio settings -->
          <div class="workshop-main">
            <h3 class="column-heading"><span class="column-step">2</span>Edit & Configure</h3>
            <form id="audio-form" class="settings-stack" style="margin-bottom: 0">
              <details class="config-card" id="panel-audio-trim">
                <summary class="card-header">✂️ Time Crop & Trim</summary>
                <div class="config-card-body">
                  <fieldset>
                    <label for="audio-enable-trim">
                      <input type="checkbox" id="audio-enable-trim" />
                      Enable Trimming / Time Crop
                    </label>
                  </fieldset>
                  <div id="audio-trim-controls" style="display: none; padding-top: 0.5rem">
                    <div class="slider-group" style="margin-bottom: 0.5rem">
                      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem">
                        <span style="font-weight: 500; font-size: 0.9rem">Cut / Clip Window Range:</span>
                        <span class="time-val">
                          <span id="audio-trim-start-val" style="font-weight: bold; color: var(--primary-color)">0.00s</span>
                          to
                          <span id="audio-trim-end-val" style="font-weight: bold; color: var(--primary-color)">0.00s</span>
                        </span>
                      </div>
                      <div class="range-slider-wrapper">
                        <div class="trim-visualizer"><div class="trim-selection" id="audio-trim-selection-bar"></div></div>
                        <input type="range" id="audio-trim-start" class="range-slider-input" min="0" max="100" step="0.01" value="0" style="z-index: 3" />
                        <input type="range" id="audio-trim-end" class="range-slider-input" min="0" max="100" step="0.01" value="100" style="z-index: 2" />
                      </div>
                    </div>
                  </div>
                </div>
              </details>

              ${enhanceVoiceCard("audio")}

              <details class="config-card" id="panel-audio-output">
                <summary class="card-header">🎧 Output Format & Encoding</summary>
                <div class="config-card-body">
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
                </div>
              </details>
            </form>
          </div>

          <!-- Column 3: output / download -->
          <div class="workshop-output">
            <h3 class="column-heading"><span class="column-step">3</span>Export & Output</h3>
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

            <details class="config-card log-section">
              <summary class="card-header">🔍 System Console & Transcoding logs (verbose)</summary>
              <div class="config-card-body">
                <div style="position: relative">
                  <button id="clear-console-btn-audio" class="outline secondary" style="position: absolute; right: 10px; top: 10px; font-size: 0.7rem; padding: 4px 10px; margin: 0; width: auto">
                    Clear Log
                  </button>
                  <pre id="log-console-audio">System diagnostic logger initialized. Waiting for media file drop...</pre>
                </div>
              </div>
            </details>
          </div>
        </div>

        <div id="batch-workspace" style="display: none">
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
              </article>
            </div>
            <!-- Column 2: shared settings applied to every image -->
            <div class="workshop-main">
              <h3 class="column-heading"><span class="column-step">2</span>Conversion Settings</h3>
              <details class="config-card" id="panel-batch-format" open>
                <summary class="card-header">💾 Output Format & Quality</summary>
                <div class="config-card-body">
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
                      <label for="batch-quality">Compression Quality</label>
                      <input type="range" id="batch-quality" min="0.1" max="1" value="0.86" step="0.01" />
                      <small id="batch-quality-label">0.86</small>
                    </div>
                  </div>
                </div>
              </details>

              <details class="config-card" id="panel-batch-resize" open>
                <summary class="card-header">📐 Resize</summary>
                <div class="config-card-body">
                  <fieldset>
                    <label for="batch-enable-resize">
                      <input type="checkbox" id="batch-enable-resize" />
                      Enable Resize (applied to all)
                    </label>
                  </fieldset>
                  <div id="batch-resize-controls" style="display: none">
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
                        <label for="batch-maxdim">Max Dimension (px)</label>
                        <input type="number" id="batch-maxdim" min="1" placeholder="e.g. 1920" />
                      </div>
                    </div>
                    <small style="display: block; color: var(--pico-muted-color); margin-top: 0.5rem; font-size: 0.75rem">
                      💡 Caps the longest side to this value (downscale only — never enlarged; aspect ratio preserved).
                      Pick a preset or type an exact size.
                    </small>
                  </div>
                </div>
              </details>

            </div>

            <!-- Column 3: actions, results queue, and logs -->
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Output</h3>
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

              <details class="config-card log-section">
                <summary class="card-header">🔍 System Console & logs (verbose)</summary>
                <div class="config-card-body">
                  <div style="position: relative">
                    <button id="clear-console-btn-batch" class="outline secondary" style="position: absolute; right: 10px; top: 10px; font-size: 0.7rem; padding: 4px 10px; margin: 0; width: auto">
                      Clear Log
                    </button>
                    <pre id="log-console-batch">System diagnostic logger initialized. Waiting for media file drop...</pre>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>

        <div id="video-batch-workspace" style="display: none">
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
              </article>
            </div>
            <!-- Column 2: shared settings applied to every video -->
            <div class="workshop-main settings-stack">
              <h3 class="column-heading"><span class="column-step">2</span>Conversion Settings</h3>
              <details class="config-card" id="panel-vbatch-codec" open>
                <summary class="card-header">💿 Output Format & Codec</summary>
                <div class="config-card-body">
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
                </div>
              </details>

              <details class="config-card" id="panel-vbatch-compress" open>
                <summary class="card-header">🗜️ Compression & Audio</summary>
                <div class="config-card-body">
                  <label for="vbatch-quality" style="display: block; margin-bottom: 0.5rem">
                    Video Compression (Subjective Quality):
                  </label>
                  <div class="quality-readout">
                    <span class="time-val time-val-primary" id="vbatch-quality-val">Medium</span>
                    <span id="vbatch-quality-rate" class="quality-rate">~3.5 Mbps</span>
                  </div>
                  <input type="range" id="vbatch-quality" min="1" max="5" value="3" step="1" />
                  <fieldset style="margin-top: 1rem; margin-bottom: 0">
                    <label for="vbatch-mute">
                      <input type="checkbox" id="vbatch-mute" />
                      🔇 Remove audio track
                    </label>
                  </fieldset>
                </div>
              </details>

              <details class="config-card" id="panel-vbatch-resize" open>
                <summary class="card-header">📐 Resize</summary>
                <div class="config-card-body">
                  <fieldset>
                    <label for="vbatch-enable-resize">
                      <input type="checkbox" id="vbatch-enable-resize" />
                      Enable Resize (applied to all)
                    </label>
                  </fieldset>
                  <div id="vbatch-resize-controls" style="display: none">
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
                        <label for="vbatch-maxdim">Max Dimension (px)</label>
                        <input type="number" id="vbatch-maxdim" min="1" placeholder="e.g. 1080" />
                      </div>
                    </div>
                    <small style="display: block; color: var(--pico-muted-color); margin-top: 0.5rem; font-size: 0.75rem">
                      💡 Caps the longest side (downscale only — never enlarged; aspect ratio preserved).
                    </small>
                  </div>
                </div>
              </details>
            </div>

            <!-- Column 3: actions, results queue, and logs -->
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Output</h3>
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

              <details class="config-card log-section">
                <summary class="card-header">🔍 System Console & logs (verbose)</summary>
                <div class="config-card-body">
                  <div style="position: relative">
                    <button id="clear-console-btn-vbatch" class="outline secondary" style="position: absolute; right: 10px; top: 10px; font-size: 0.7rem; padding: 4px 10px; margin: 0; width: auto">
                      Clear Log
                    </button>
                    <pre id="log-console-vbatch">System diagnostic logger initialized. Waiting for media file drop...</pre>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>
        <div id="video-sequence-workspace" style="display: none">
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
            </div>
            <div class="workshop-main settings-stack">
              <h3 class="column-heading"><span class="column-step">2</span>Trim &amp; output</h3>
              <article class="info-card">
                <header class="card-header">Selected clip</header>
                <p id="sequence-clip-name">Select a clip to preview and trim.</p>
                <video id="sequence-preview" controls playsinline preload="metadata" hidden></video>
                <p id="sequence-preview-status" class="sequence-error" role="status" hidden></p>
                <fieldset id="sequence-clip-fields">
                  <div class="grid">
                    <label>Trim start (s)<input type="number" id="sequence-start" min="0" step="any" /></label>
                    <label>Trim end (s)<input type="number" id="sequence-end" min="0" step="any" /></label>
                  </div>
                  <div class="ui-toolbar">
                    <button type="button" id="sequence-set-start" class="outline secondary">Start at playhead</button>
                    <button type="button" id="sequence-set-end" class="outline secondary">End at playhead</button>
                    <button type="button" id="sequence-play" class="outline">Preview trim</button>
                  </div>
                </fieldset>
              </article>
              <details class="config-card" open>
                <summary class="card-header">Output settings</summary>
                <div class="config-card-body">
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
                </div>
              </details>
            </div>
            <div class="workshop-output">
              <h3 class="column-heading"><span class="column-step">3</span>Joined video</h3>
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
                <a id="sequence-download" role="button" download>Download joined video</a>
                <button type="button" id="sequence-edit" class="outline">Edit joined video</button>
              </article>
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer
      style="
        margin-top: 4rem;
        padding: 1.5rem 0;
        border-top: 1px solid var(--pico-muted-border-color);
        text-align: center;
        font-size: 0.85rem;
        color: var(--pico-muted-color);
      "
    >
      <p>Powered by <strong>WebCodecs</strong> & <strong>MediaBunny</strong>. Built by Cacheflowe 👋</p>
    </footer>
`;

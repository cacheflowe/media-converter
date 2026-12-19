// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon } from "../uiKit";

/** Start screen: drop zone, screen/camera capture cards, organizer entry and feature overview. */
export const ENTRY_MARKUP = /*html*/ `      <p id="load-error" class="ui-callout ui-callout--danger" role="alert" hidden></p>
      <div class="entry-grid">
      <div id="dropzone" role="region" aria-labelledby="dropzone-title">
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
            <h3 id="dropzone-title">Convert your media</h3>
            <p class="dropzone-hint">
              Drag &amp; drop files or a folder here, or choose them from your device
            </p>
          </div>
        </div>
        <div class="entry-actions">
          <button type="button" id="choose-files" class="secondary">Choose files</button>
          <!-- Folder workspace (desktop Chrome/Edge): browse a folder's media, open files to edit or batch -->
          <span id="folder-entry" class="entry-actions" hidden>
            <button type="button" id="folder-open" class="secondary">📂 Choose folder</button>
          </span>
        </div>
        <button type="button" id="folder-continue" class="entry-continue folder-continue" hidden></button>
        <p id="dropzone-status" aria-busy="true"></p>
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
        <button type="button" id="capture-open" class="secondary" aria-controls="capture-panel" aria-expanded="false">${uiIcon("screen")}Start Screen Capture</button>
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
          <button type="button" id="capture-start" class="secondary">${uiIcon("record")}Start Recording</button>
          <button type="button" id="capture-audio" class="secondary outline" title="Record tab/system audio (and mic if checked) to the audio editor">${uiIcon("audio")}Record Audio Only</button>
          <button type="button" id="capture-stop" class="contrast" style="display: none">${uiIcon("stop")}Stop Recording</button>
          <!-- While recording with the webcam: a small copy of the frames being recorded -->
          <canvas id="capture-live-preview" class="capture-layout-preview" style="display: none" title="What's being recorded"></canvas>
        </div>
        <div id="capture-shot" class="capture-shot screen-shot-actions">
          <button type="button" id="capture-screenshot" class="secondary outline">${uiIcon("camera")}Screenshot</button>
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
        <button type="button" id="camera-open" class="secondary">${uiIcon("video")}Open Camera</button>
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
              <span class="capture-device-label">${uiIcon("video")}</span>
              <select id="camera-device" aria-label="Main camera"></select>
            </span>
            <span id="camera-secondary-row" class="capture-device-row" hidden>
              <span class="capture-device-label">${uiIcon("video")}</span>
              <select id="camera-secondary-device" aria-label="Second camera"></select>
            </span>
            <select id="camera-framing" aria-label="Framing" title="Crop the recording">
              <option value="original" selected>Camera's framing</option>
              <option value="portrait">Portrait 9:16</option>
              <option value="square">Square 1:1</option>
            </select>
            <label><input type="checkbox" id="camera-mic" checked /> Microphone</label>
            <span id="camera-mic-row" class="capture-device-row">
              <span class="capture-device-label">${uiIcon("mic")}</span>
              <select id="camera-mic-device" aria-label="Microphone"></select>
              <span class="capture-meter" title="Microphone level"><span id="camera-mic-level"></span></span>
            </span>
          </div>
          <small class="capture-subtitle">Two cameras require compatible hardware and browser support; iPhone browsers may only allow one at a time. Choose the main and second camera after opening.</small>
          <div class="ui-toolbar">
            <button type="button" id="camera-start" class="secondary">${uiIcon("record")}Start Recording</button>
            <button type="button" id="camera-stop" class="contrast" style="display: none">${uiIcon("stop")}Stop Recording</button>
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
        <button type="button" class="entry-continue folder-continue" hidden></button>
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
          <li><strong>Batch &amp; join</strong> Convert multiple images, videos or audio files, download a ZIP, or join video clips. Open a folder to browse its media and pick files.</li>
          <li><strong>Capture &amp; organize</strong> Record your screen or camera, take screenshots, or sort files into project folders.</li>
          <li class="feature-formats"><strong>Supported formats</strong> Video: MP4, WebM, MOV · Images: PNG, JPG, WebP, AVIF, HEIC/HEIF · Audio: MP3, WAV, M4A, FLAC, OGG.</li>
        </ul>
      </section>`;

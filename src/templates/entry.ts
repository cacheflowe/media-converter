// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon, type UiIconName } from "../uiKit";

type Feature = { icon: UiIconName; name: string; text: string; ai?: boolean };
type FeatureGroup = { title: string; how: string; wide?: boolean; features: Feature[] };

/** Everything the toolkit does, grouped by what you start with. Keep in step with new features. */
const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: "Open a video",
    how: "Most of these can be combined in one export.",
    wide: true,
    features: [
      { icon: "scissors", name: "Trim and cut", text: "Split, trim and reorder on a timeline." },
      { icon: "transcript", name: "Edit by transcript", text: "Delete words, pauses and “ums” to cut the video.", ai: true },
      { icon: "scenes", name: "Find scenes", text: "Detect the cuts, then keep or download the shots you want." },
      { icon: "crop", name: "Crop, resize, rotate", text: "Drag a crop box on the picture or type exact sizes." },
      { icon: "phone", name: "Format for social", text: "Vertical, square, portrait or landscape, cropped or with blurred bars." },
      { icon: "person", name: "Follow a person", text: "The crop moves to keep them in frame, ready for vertical video.", ai: true },
      { icon: "speed", name: "Change speed", text: "Slow motion or time-lapse, with or without the pitch change." },
      { icon: "captions", name: "Caption it", text: "Transcribe speech, fix the words, burn in or save SRT / VTT.", ai: true },
      { icon: "music", name: "Add music or narration", text: "Mix in an audio file, or record your voice while the video plays." },
      { icon: "bg-remove", name: "Remove the background", text: "Replace it with a blur, a color, an image or transparency.", ai: true },
      { icon: "film", name: "Smooth the motion", text: "Create in-between frames for higher frame rates or slow motion.", ai: true },
      { icon: "upscale", name: "Upscale 2×", text: "Enlarge low-resolution footage with sharper detail.", ai: true },
      { icon: "image", name: "Pull out a piece", text: "Save a GIF, a still frame, the soundtrack or a transcript." },
      { icon: "compress", name: "Convert or shrink", text: "MP4 or WebM at the quality you choose, or copy it without re-encoding." },
    ],
  },
  {
    title: "Open an image",
    how: "Or paste a screenshot from the clipboard.",
    features: [
      { icon: "format", name: "Convert or shrink", text: "JPEG, PNG, WebP or AVIF, including from iPhone HEIC." },
      { icon: "crop", name: "Crop, resize, rotate", text: "By hand, by exact size or to a social format." },
      { icon: "redact", name: "Hide private details", text: "Brush over them with blur, pixels or solid color." },
      { icon: "text-scan", name: "Copy text from a picture", text: "Pick lines from a screenshot or photo.", ai: true },
      { icon: "bg-remove", name: "Remove the background", text: "Transparent or a solid color.", ai: true },
      { icon: "upscale", name: "Upscale 2×", text: "Enlarge small images with sharper detail.", ai: true },
      { icon: "code", name: "Copy as Base64", text: "A lightweight PNG to paste into code." },
    ],
  },
  {
    title: "Open an audio file",
    how: "Edit on the waveform.",
    features: [
      { icon: "scissors", name: "Trim and cut", text: "Keep one or more sections, joined or as separate files." },
      { icon: "mic", name: "Clean up a voice", text: "Reduce noise, balance the tone and even out loudness. Works on video too.", ai: true },
      { icon: "transcript", name: "Transcribe speech", text: "Download plain text or timed VTT.", ai: true },
      { icon: "format", name: "Convert", text: "MP3, M4A, Opus, WAV or FLAC." },
    ],
  },
  {
    title: "Open several files or a folder",
    how: "Drop them all at once.",
    features: [
      { icon: "copy", name: "Batch convert", text: "Same settings for every image, video or audio file, in one ZIP." },
      { icon: "sparkles", name: "Batch AI cleanup", text: "Upscale, remove backgrounds or clean up voices across the set.", ai: true },
      { icon: "film", name: "Join videos on a timeline", text: "Split, trim, reorder, crop and caption several clips as one video, with music." },
      { icon: "media", name: "Browse a folder", text: "Preview its media and open files to edit without leaving it." },
    ],
  },
  {
    title: "Record something new",
    how: "Recordings open in the editor.",
    features: [
      { icon: "screen", name: "Record your screen", text: "A screen, window or tab, with sound, mic and a webcam overlay." },
      { icon: "camera", name: "Take a screenshot", text: "Right away or on a short delay." },
      { icon: "video", name: "Record your camera", text: "Original, vertical or square, with one or two cameras." },
      { icon: "audio", name: "Record audio only", text: "From a tab, the system or your microphone." },
    ],
  },
  {
    title: "Organize a folder",
    how: "Desktop Chrome or Edge.",
    features: [
      { icon: "arrow-right", name: "Sort into projects", text: "Preview each file, then move or copy it with one key." },
      { icon: "waveform", name: "Audition audio samples", text: "Each one plays as you step through the list." },
      { icon: "undo", name: "Undo mistakes", text: "Rename as you go and reverse recent moves." },
    ],
  },
  {
    title: "On every export",
    how: "Your files never leave this device.",
    features: [
      { icon: "shield", name: "Remove metadata", text: "Location, device, dates and author are stripped by default." },
      { icon: "download", name: "Save to a folder", text: "Write straight to a project folder in desktop Chrome or Edge." },
    ],
  },
];

const featureItem = (f: Feature) => /*html*/ `
              <li>
                ${uiIcon(f.icon)}
                <div><strong>${f.name}</strong>${f.ai ? ' <span class="ui-tag">AI</span>' : ""}<span class="feature-text">${f.text}</span></div>
              </li>`;

const featureGroup = (g: FeatureGroup) => /*html*/ `
          <section class="feature-group${g.wide ? " feature-group--wide" : ""}">
            <h3>${g.title}</h3>
            <p>${g.how}</p>
            <ul class="feature-list">${g.features.map(featureItem).join("")}
            </ul>
          </section>`;

/** Start screen: drop zone, screen/camera capture cards, organizer entry and feature overview. */
export const ENTRY_MARKUP = /*html*/ `      <p id="load-error" class="ui-callout ui-callout--danger" role="alert" hidden></p>
      <!-- Saved work from last time (src/projectAutosave.ts) -->
      <div id="resume-project" class="ui-callout resume-project" role="region" aria-label="Saved work" hidden>
        <span id="resume-text" aria-live="polite"></span>
        <div class="ui-toolbar ui-toolbar--compact">
          <button type="button" id="resume-open">${uiIcon("undo")}Resume</button>
          <button type="button" id="resume-choose" hidden>${uiIcon("video")}Choose the video</button>
          <button type="button" id="resume-skip" class="secondary outline" hidden>Go on without</button>
          <button type="button" id="resume-discard" class="secondary outline">${uiIcon("trash")}Discard</button>
        </div>
        <input type="file" id="resume-file" accept="video/*" multiple hidden />
      </div>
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
            <h3 id="dropzone-title">Convert and edit media</h3>
            <p class="dropzone-hint">
              Drop videos, images, audio or a whole folder here. The right editor opens for what you add.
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
            <p class="capture-subtitle">Record or screenshot a screen, window or tab, with sound, mic and webcam. Then edit it here.</p>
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
            <p class="capture-subtitle">Film yourself in landscape, vertical or square, with one or two cameras. Then edit it here.</p>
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
            <p class="capture-subtitle">Preview a folder of media and sort it into project folders, one key per file. Requires desktop Chrome or Edge.</p>
          </div>
        </div>
        <button type="button" id="organizer-open" class="secondary">Organize files</button>
        <button type="button" class="entry-continue folder-continue" hidden></button>
      </div>
      </div>

      <section id="feature-overview" class="feature-overview" aria-labelledby="feature-overview-title">
        <h2 id="feature-overview-title">What you can do</h2>
        <p>Everything runs in your browser, with no uploads and no account. Tools marked <span class="ui-tag">AI</span> download a model the first time you use them. Some features depend on your browser or device.</p>
        <div class="feature-groups">${FEATURE_GROUPS.map(featureGroup).join("")}
        </div>
        <p class="feature-formats"><strong>Opens</strong> Video: MP4, WebM, MOV · Images: PNG, JPG, WebP, AVIF, HEIC/HEIF · Audio: MP3, WAV, M4A, FLAC, OGG</p>
      </section>`;

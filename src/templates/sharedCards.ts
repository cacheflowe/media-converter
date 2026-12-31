// Cards shared by more than one workspace template.
import { SOCIAL_PRESETS } from "../socialFormat";
import { uiIcon, uiRangeField, uiStatus, uiSwitch, type UiIconName } from "../uiKit";

/** "Enhance Voice" card, used by the video, audio and timeline workspaces (IDs are `${prefix}-enhance-*`). */
export const enhanceVoiceCard = (
  prefix: string,
  { label = "Clean up and master a voiceover (re-encodes the audio)", note = "Applied on conversion. Loudness is measured first, so this adds an extra pass.", after = "" } = {},
) => /*html*/ `
<details class="config-card" id="panel-${prefix}-enhance">
                <summary class="card-header">${uiIcon("mic")}Enhance Voice${uiStatus()}</summary>
                <div class="config-card-body">
                  <div class="ui-switch-group">
                    ${uiSwitch({ id: `${prefix}-enhance-enable`, label })}
                  <div id="${prefix}-enhance-controls" class="ui-switch-body">
                    <fieldset>
                      <label for="${prefix}-enhance-neural" title="Resemble Enhance's denoiser, run in your browser (ONNX). Removes background noise and room tone without generating new audio.">
                        <input type="checkbox" id="${prefix}-enhance-neural" /> AI noise reduction (Resemble denoiser)
                      </label>
                      <select id="${prefix}-enhance-neural-mix" aria-label="AI noise reduction strength" disabled>
                        <option value="1">Full strength</option>
                        <option value="0.8" selected>Natural (80% wet)</option>
                        <option value="0.6">Light (60% wet)</option>
                      </select>
                      <small class="ui-hint">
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
                    <small class="ui-hint">
                      ${note}
                    </small>
                  </div>
                  ${after}
                  </div>
                </div>
              </details>`;

/**
 * Whisper model + language selects (`${prefix}-model`, `${prefix}-language`),
 * shared by Captions, Edit by Transcript and the transcript exports.
 */
export const whisperSettings = (prefix: string) => /*html*/ `
    <div class="grid">
      <div>
        <label for="${prefix}-model">Model</label>
        <select id="${prefix}-model">
          <option value="small" selected>Accurate (Whisper small)</option>
          <option value="base">Fast (Whisper base)</option>
        </select>
      </div>
      <div>
        <label for="${prefix}-language">Language</label>
        <select id="${prefix}-language">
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
    </div>`;

export const whisperDownloadHint = /*html*/ `
<small class="ui-hint">
  Downloads the model on first use, then it's cached: base is about 80 MB (200 MB with a GPU), small
  about 250 MB (600 MB with a GPU). Fast with a GPU (WebGPU); much slower without. Phones use the CPU, where Fast is the better pick.
</small>`;

/** The caption look, a count and the subtitle downloads (Captions, Timeline). The look is wired by src/captionStyle.ts. */
export const captionStyleFields = (prefix: string, burnLabel: string) => /*html*/ `
<div class="ui-switch-group">
${uiSwitch({ id: `${prefix}-burn`, label: burnLabel, checked: true })}
<div class="ui-switch-body">
<div class="grid caption-style-grid">
  <div>
    <label for="${prefix}-position">Position</label>
    <select id="${prefix}-position">
      <option value="bottom" selected>Bottom</option>
      <option value="middle">Middle</option>
      <option value="top">Top</option>
    </select>
  </div>
  <div>
    <label for="${prefix}-size">Size</label>
    <select id="${prefix}-size">
      <option value="small">Small</option>
      <option value="medium" selected>Medium</option>
      <option value="large">Large</option>
    </select>
  </div>
  <div>
    <label for="${prefix}-color">Highlight</label>
    <select id="${prefix}-color">
      <option value="yellow" selected>Yellow</option>
      <option value="green">Green</option>
      <option value="pink">Pink</option>
      <option value="cyan">Cyan</option>
      <option value="none">None</option>
    </select>
  </div>
</div>
<fieldset>
  <label for="${prefix}-uppercase">
    <input type="checkbox" id="${prefix}-uppercase" checked /> UPPERCASE
  </label>
</fieldset>
</div>
</div>
<div class="caption-results-header">
  <span id="${prefix}-summary"></span>
  <span class="ui-toolbar--touch">
    <button type="button" id="${prefix}-download-srt" class="secondary outline">${uiIcon("download")}.srt</button>
    <button type="button" id="${prefix}-download-vtt" class="secondary outline">${uiIcon("download")}.vtt</button>
  </span>
</div>`;

export const transcriptExportCard = (prefix: "audio" | "video") => /*html*/ `
<details class="config-card" id="panel-${prefix}-transcript">
  <summary class="card-header">${uiIcon("transcript")}Export transcript (.txt / .vtt)</summary>
  <div class="config-card-body">
    <small>Transcribes the entire original ${prefix === "video" ? "soundtrack" : "audio"} in your browser with Whisper.
      Trims${prefix === "video" ? ", enhancements, added audio, and caption edits are" : " and enhancements are"} not applied.
      The model downloads on first use and is cached (Fast ~80 MB CPU / ~200 MB GPU;
      Accurate ~250 MB CPU / ~600 MB GPU).</small>
    ${whisperSettings(`${prefix}-transcript`)}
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

export interface ConfigCardOptions {
  /** Element id of the `<details>` (panels are looked up by id in the workflows). */
  id?: string;
  /** Summary text; may contain inline HTML. */
  title: string;
  /** Stroke icon before the title (`UI_ICONS`); panels use these instead of emoji. */
  icon?: UiIconName;
  open?: boolean;
  /** Text of the summary's badge while something in the panel is on (see uiStatus()). */
  status?: string;
  /** Extra classes after `config-card`. */
  className?: string;
}

/** Collapsible settings panel: `<details class="config-card">` with a header and padded body. */
export const configCard = ({ id, title, icon, open, status, className }: ConfigCardOptions, body: string) => /*html*/ `
<details class="config-card${className ? ` ${className}` : ""}"${id ? ` id="${id}"` : ""}${open ? " open" : ""}>
  <summary class="card-header">${icon ? uiIcon(icon) : ""}${title}${uiStatus(status)}</summary>
  <div class="config-card-body">${body}</div>
</details>`;

/** The collapsible diagnostics console at the bottom of each workspace's output column. */
export const consoleCard = (clearButtonId: string, consoleId: string) =>
  configCard(
    { icon: "terminal", title: "System Console & Transcoding logs (verbose)", className: "log-section" },
    /*html*/ `
  <div class="console-wrap">
    <button id="${clearButtonId}" class="outline secondary ui-btn-sm console-clear">
      Clear Log
    </button>
    <pre id="${consoleId}">System diagnostic logger initialized. Waiting for media file drop...</pre>
  </div>`,
  );

/**
 * "Social format" panel, used by the video and image workspaces
 * (IDs are `${prefix}-social-*`; wired by src/socialPanel.ts).
 */
export const socialFormatCard = (prefix: "video" | "img") =>
  configCard(
    { id: `panel-${prefix}-social`, icon: "phone", title: "Social Format" },
    /*html*/ `
  <div class="ui-switch-group">
    ${uiSwitch({ id: `${prefix}-social-enable`, label: "Export for social media" })}
  <div id="${prefix}-social-controls" class="ui-switch-body ui-stack">
    <div>
      <label for="${prefix}-social-preset" class="ui-field-label">Format</label>
      <select id="${prefix}-social-preset">
        ${SOCIAL_PRESETS.map((p, i) => `<option value="${p.id}"${i === 2 ? " selected" : ""}>${p.label}</option>`).join("")}
      </select>
    </div>
    <div>
      <span id="${prefix}-social-mode-label" class="ui-field-label">Framing</span>
      <div class="ui-segmented" role="radiogroup" aria-labelledby="${prefix}-social-mode-label">
        <label class="ui-segmented-item">
          <input type="radio" name="${prefix}-social-mode" value="fill" checked />
          <span>${uiIcon("crop")}Crop to fill</span>
        </label>
        <label class="ui-segmented-item">
          <input type="radio" name="${prefix}-social-mode" value="fit" />
          <span>${uiIcon("media")}Fit whole frame</span>
        </label>
      </div>
    </div>
    <div id="${prefix}-social-bg-wrap" hidden>
      <label for="${prefix}-social-bg" class="ui-field-label">Background behind the frame</label>
      <select id="${prefix}-social-bg">
        <option value="blur" selected>Blurred copy of the picture</option>
        <option value="#000000">Black</option>
        <option value="#ffffff">White</option>
        <option value="custom">Custom color…</option>
      </select>
      <input type="color" id="${prefix}-social-color" value="#1e1e1e" aria-label="Background color" hidden />
    </div>
    <small id="${prefix}-social-hint" class="ui-hint"></small>
    ${prefix === "video" ? `<button type="button" id="video-social-follow" class="secondary outline ui-btn-sm">${uiIcon("person")}Follow a person</button>` : ""}
  </div>
</div>`,
  );

/**
 * Privacy pass notice for a workspace's attributes card: what identifying metadata the
 * source carries and whether exports drop it. `canKeep` adds the shared "Remove metadata"
 * switch (video/audio); image exports are always re-encoded without metadata.
 */
export const privacyNotice = (prefix: string, canKeep = true) => /*html*/ `
<div class="ui-stack privacy-notice" id="${prefix}-privacy">
                <strong class="ui-field-label">${uiIcon("shield")} Privacy</strong>
                ${
                  canKeep
                    ? `<label class="ui-switch" for="${prefix}-privacy-strip">
                  <input type="checkbox" role="switch" id="${prefix}-privacy-strip" checked />
                  Remove metadata on export (location, device, dates)
                </label>`
                    : ""
                }
                <p class="ui-hint" id="${prefix}-privacy-found" aria-live="polite">No file loaded.</p>
              </div>`;

/**
 * "Remove Background (AI)" card (IDs are `${prefix}-bg-remove-*`, wired by
 * src/bgRemoveControls.ts). Images fill with transparency or a color; video
 * adds a blurred or image background and a preview of the player's frame.
 */
export const bgRemoveCard = (prefix: string, kind: "image" | "video", { preview = false } = {}) => {
  const video = kind === "video";
  return configCard({ id: `panel-${prefix}-bg-remove`, icon: "bg-remove", title: "Remove Background (AI)" }, /*html*/ `
    <div class="ui-switch-group">
    ${uiSwitch({ id: `${prefix}-enable-bg-remove`, label: "Remove background" })}
    <div class="ui-switch-body">
    <label for="${prefix}-bg-remove-model">Model</label>
    <select id="${prefix}-bg-remove-model">${
      video
        ? `<option value="fast" selected>Fast — MODNet (people; best for video)</option>
      <option value="quality">Quality — ORMBG (any subject, much slower)</option>`
        : `<option value="quality" selected>Quality — ORMBG (objects, portraits &amp; fine edges)</option>
      <option value="fast">Fast — MODNet (lightweight, best for portraits)</option>`
    }</select>
    <label for="${prefix}-bg-remove-fill">Background</label>
    <select id="${prefix}-bg-remove-fill">${
      video
        ? `<option value="blur" selected>Blur the original background</option>
      <option value="color">Solid color…</option>
      <option value="image">Image…</option>
      <option value="transparent">Transparent (WebM + VP9)</option>`
        : `<option value="transparent" selected>Transparent</option>
      <option value="white">Solid white</option>
      <option value="black">Solid black</option>
      <option value="custom">Custom color…</option>`
    }</select>
    <div id="${prefix}-bg-remove-color-wrap" hidden>
      <label for="${prefix}-bg-remove-color">Fill color</label>
      <input type="color" id="${prefix}-bg-remove-color" value="${video ? "#1f2937" : "#ffffff"}" />
    </div>${
      video
        ? /*html*/ `
    <div id="${prefix}-bg-remove-image-wrap" hidden>
      <label for="${prefix}-bg-remove-image">Background image</label>
      <input type="file" id="${prefix}-bg-remove-image" accept="image/*" />
    </div>
    ${uiRangeField({ id: `${prefix}-bg-remove-blur`, label: "Blur", min: 1, max: 10, step: 1, value: 5, format: "{v}", scale: ["Light", "Heavy"], wrapperId: `${prefix}-bg-remove-blur-wrap` })}`
        : ""
    }
    <p id="${prefix}-bg-remove-warn" class="ui-callout ui-callout--warn" hidden></p>${
      preview
        ? /*html*/ `
    <div class="ui-toolbar ui-toolbar--compact">
      <button type="button" id="${prefix}-bg-remove-preview-btn" class="secondary outline ui-btn-sm">${uiIcon("bg-remove")}Preview current frame</button>
    </div>
    <canvas id="${prefix}-bg-remove-preview" class="bg-remove-preview ui-checkerboard" hidden aria-label="Background removal preview"></canvas>`
        : ""
    }
    <small id="${prefix}-bg-remove-status" class="ui-hint">${
      video
        ? "Runs on every frame, on your GPU when available, so expect it to run slower than real time. The model downloads once and is cached."
        : "Runs locally in your browser. The model downloads once on first use and is cached."
    }</small>
    </div>
    </div>`);
};

/**
 * "AI Upscale (2x)" card. IDs are `${prefix}-enable-upscale`, `${prefix}-upscale-model`
 * and `${prefix}-upscale-status` (no prefix: `enable-upscale`, … for the video workspace).
 */
export const upscaleCard = (prefix: string, { defaultModel = "quality", hint }: { defaultModel?: "quality" | "fast"; hint: string }) => {
  const p = prefix ? `${prefix}-` : "";
  return configCard({ id: `panel-${p}upscale`, icon: "upscale", title: "AI Upscale (2x)" }, /*html*/ `
    <div class="ui-switch-group">
    ${uiSwitch({ id: `${p}enable-upscale`, name: `${p}enable-upscale`, label: "Enable AI upscale" })}
    <div class="ui-switch-body">
    <label for="${p}upscale-model">Model</label>
    <select id="${p}upscale-model" name="${p}upscale-model">
      <option value="fast"${defaultModel === "fast" ? " selected" : ""}>Fast — Real-ESRGAN general v3 (5 MB download)</option>
      <option value="quality"${defaultModel === "quality" ? " selected" : ""}>Quality — Real-ESRGAN x2plus (67 MB download, much slower)</option>
    </select>
    <small id="${p}upscale-status" class="ui-hint">${hint}</small>
    </div>
    </div>`);
};

/** Follows a download button's label: "to 📁 renders" while exports save into a folder (src/outputFolderPanel.ts). */
export const saveTarget = /*html*/ `<span class="save-target" data-save-target hidden></span>`;

/**
 * "Save to" output folder control for a workspace's output column, above its
 * export button (wired by src/outputFolderPanel.ts; one setting for all workspaces).
 */
export const outputFolderCard = (prefix: string) => /*html*/ `
<details class="output-folder" id="${prefix}-output-folder" data-output-folder>
  <summary>
    <span class="output-folder-heading">Save to</span>
    <span class="output-folder-where"><span aria-hidden="true">📁</span><span class="output-folder-label">Downloads</span></span>
  </summary>
  <div class="output-folder-body">
    <p class="ui-hint output-folder-summary"></p>
    <div class="ui-callout ui-callout--warn output-folder-reconnect" hidden>
      <span>The browser needs your OK to keep saving into this folder.</span>
      <button type="button" class="ui-btn-sm output-folder-reconnect-btn">Reconnect</button>
    </div>
    <div class="output-folder-tree ui-tree-frame" hidden></div>
    <div class="output-folder-new" hidden>
      <input type="text" class="output-folder-new-name" aria-label="New folder name" placeholder="New folder name" autocomplete="off" />
      <button type="button" class="ui-btn-sm output-folder-new-create">Create</button>
      <button type="button" class="secondary outline ui-btn-sm output-folder-new-cancel">Cancel</button>
    </div>
    <div class="ui-toolbar ui-toolbar--compact">
      <button type="button" class="secondary outline ui-btn-sm output-folder-new-btn" hidden>New folder</button>
      <button type="button" class="secondary ui-btn-sm output-folder-choose">Choose folder…</button>
      <button type="button" class="secondary outline ui-btn-sm output-folder-clear" hidden>Stop using folder</button>
    </div>
    <p class="ui-hint output-folder-unsupported" hidden>
      Saving into a folder needs desktop Chrome or Edge. Exports go to your browser's Downloads folder.
    </p>
  </div>
</details>`;

/**
 * Audio "Output Format & Encoding" panel, shared by the audio editor and the
 * audio batch (IDs are `${prefix}-out-format`, `-out-bitrate`, `-out-samplerate`,
 * `-out-channels`; the bitrate field sits in `${prefix}-bitrate-wrap`).
 */
export const audioOutputCard = (prefix: "audio" | "abatch", opts: { open?: boolean; hint?: string } = {}) =>
  configCard(
    { id: `panel-${prefix}-output`, icon: "audio", title: "Output Format & Encoding", open: opts.open },
    /*html*/ `
  <div class="grid">
    <div>
      <label for="${prefix}-out-format">Output Format</label>
      <select id="${prefix}-out-format" name="${prefix}-out-format">
        <option value="mp3" selected>MP3 (.mp3)</option>
        <option value="m4a">M4A / AAC (.m4a)</option>
        <option value="opus">Opus (.ogg)</option>
        <option value="wav">WAV (.wav, lossless)</option>
        <option value="flac">FLAC (.flac, lossless)</option>
      </select>
    </div>
    <div id="${prefix}-bitrate-wrap">
      <label for="${prefix}-out-bitrate">Bitrate</label>
      <select id="${prefix}-out-bitrate" name="${prefix}-out-bitrate">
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
      <label for="${prefix}-out-samplerate">Sample Rate</label>
      <select id="${prefix}-out-samplerate" name="${prefix}-out-samplerate">
        <option value="0" selected>Original</option>
        <option value="48000">48,000 Hz</option>
        <option value="44100">44,100 Hz</option>
        <option value="32000">32,000 Hz</option>
        <option value="22050">22,050 Hz</option>
      </select>
    </div>
    <div>
      <label for="${prefix}-out-channels">Channels</label>
      <select id="${prefix}-out-channels" name="${prefix}-out-channels">
        <option value="0" selected>Original</option>
        <option value="1">1 (Mono)</option>
        <option value="2">2 (Stereo)</option>
      </select>
    </div>
  </div>${opts.hint ? `
  <small class="ui-hint">${opts.hint}</small>` : ""}`,
  );

/** Output settings for several clips made into one video (the timeline). Wired by src/sequenceOutput.ts. */
export const sequenceOutputFields = (prefix: string) => /*html*/ `
                <fieldset id="${prefix}-settings">
                  <div class="grid">
                    <label>Format
                      <select id="${prefix}-format"><option value="mp4">MP4 (.mp4)</option><option value="webm">WebM (.webm)</option></select>
                    </label>
                    <label>Video codec
                      <select id="${prefix}-codec"><option value="avc">H.264 / AVC</option><option value="hevc">H.265 / HEVC</option></select>
                    </label>
                  </div>
                  <label>Output size
                    <select id="${prefix}-size">
                      <option value="first">Match first clip</option>
                      <option value="1920x1080">Landscape 1920 x 1080</option>
                      <option value="1280x720">Landscape 1280 x 720</option>
                      <option value="1080x1920">Portrait 1080 x 1920</option>
                      <option value="1080x1350">Portrait 1080 x 1350</option>
                      <option value="1080x1080">Square 1080 x 1080</option>
                    </select>
                  </label>
                  <small id="${prefix}-dimensions" class="ui-hint"></small>
                  <div class="grid">
                    <label>Frame rate
                      <select id="${prefix}-fps"><option value="24">24 fps</option><option value="30" selected>30 fps</option><option value="60">60 fps</option></select>
                    </label>
                    <label>Quality
                      <select id="${prefix}-quality">
                        <option value="1">Very low</option><option value="2">Low</option><option value="3" selected>Medium</option>
                        <option value="4">High</option><option value="5">Very high</option>
                      </select>
                    </label>
                  </div>
                  <label><input type="checkbox" id="${prefix}-audio" checked /> Keep clip audio</label>
                  <small class="ui-hint">Audio is normalized to stereo 48 kHz, 128 kbps AAC (MP4) or Opus (WebM). Silent clips stay silent. Video is re-encoded; audio preparation and the output use memory.</small>
                </fieldset>`;

// Cards shared by more than one workspace template.
import { SOCIAL_PRESETS } from "../socialFormat";
import { uiIcon } from "../uiKit";

/** "Enhance Voice" card, used by both the video and audio workspaces (IDs are `${prefix}-enhance-*`). */
export const enhanceVoiceCard = (prefix: string) => /*html*/ `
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

/**
 * Whisper model + language selects (`${prefix}-model`, `${prefix}-language`),
 * shared by Captions, Edit by Transcript and the transcript exports.
 */
export const whisperSettings = (prefix: string) => /*html*/ `
    <div class="grid" style="margin-bottom: 0.25rem">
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

export const transcriptExportCard = (prefix: "audio" | "video") => /*html*/ `
<details class="config-card" id="panel-${prefix}-transcript">
  <summary class="card-header">📝 Export transcript (.txt / .vtt)</summary>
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
  open?: boolean;
  /** Extra classes after `config-card`. */
  className?: string;
}

/** Collapsible settings panel: `<details class="config-card">` with a header and padded body. */
export const configCard = ({ id, title, open, className }: ConfigCardOptions, body: string) => /*html*/ `
<details class="config-card${className ? ` ${className}` : ""}"${id ? ` id="${id}"` : ""}${open ? " open" : ""}>
  <summary class="card-header">${title}</summary>
  <div class="config-card-body">${body}</div>
</details>`;

/** The collapsible diagnostics console at the bottom of each workspace's output column. */
export const consoleCard = (clearButtonId: string, consoleId: string) =>
  configCard(
    { title: "🔍 System Console & Transcoding logs (verbose)", className: "log-section" },
    /*html*/ `
  <div style="position: relative">
    <button id="${clearButtonId}" class="outline secondary" style="position: absolute; right: 10px; top: 10px; font-size: 0.7rem; padding: 4px 10px; margin: 0; width: auto">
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
    { id: `panel-${prefix}-social`, title: "📱 Social Format" },
    /*html*/ `
  <label class="ui-switch" for="${prefix}-social-enable">
    <input type="checkbox" role="switch" id="${prefix}-social-enable" /> Export for social media
  </label>
  <div id="${prefix}-social-controls" class="ui-stack" hidden>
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

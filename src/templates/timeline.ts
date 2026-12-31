// Markup fragment composed into TOOLKIT_MARKUP by src/toolkitTemplate.ts.
import { uiIcon, uiSwitch, uiNumberField, uiRangeField, type UiIconName } from "../uiKit";
import { captionStyleFields, configCard, enhanceVoiceCard, outputFolderCard, saveTarget, sequenceOutputFields, whisperDownloadHint, whisperSettings } from "./sharedCards";

const tool = (id: string, icon: UiIconName, label: string, title = label) =>
  /*html*/ `<button type="button" id="timeline-${id}" class="secondary outline" title="${title}">${uiIcon(icon)}${label}</button>`;
const iconTool = (id: string, icon: UiIconName, title: string) =>
  /*html*/ `<button type="button" id="timeline-${id}" class="secondary outline" title="${title}" aria-label="${title}">${uiIcon(icon)}</button>`;

/** Timeline workspace (`src/timelineWorkflow.ts`). */
export const TIMELINE_MARKUP = /*html*/ `        <div id="timeline-workspace" style="display: none">
          <div class="timeline-layout">
            <div class="settings-stack">
            <article class="info-card timeline-editor" id="timeline-editor">
              <div class="batch-mode-toggle ui-segmented" role="group" aria-label="Video processing mode">
                <button type="button" id="timeline-to-batch" class="ui-segmented-item" aria-pressed="false">Batch</button>
                <button type="button" id="timeline-mode" class="ui-segmented-item" aria-pressed="true">Timeline</button>
              </div>
              <div class="timeline-preview" id="timeline-preview">
                <canvas id="timeline-stage" class="timeline-stage" width="1280" height="720" role="img" aria-label="Video preview"></canvas>
                <canvas id="timeline-caption-overlay" class="caption-overlay" aria-hidden="true"></canvas>
                <div id="timeline-crop-host" class="timeline-crop-host" hidden></div>
              </div>
              <div class="timeline-transport">
                <button type="button" id="timeline-play" class="timeline-play"></button>
                <span id="timeline-time" class="time-val"></span>
                <span class="ui-toolbar ui-toolbar--compact ui-toolbar--touch">
                  ${iconTool("undo", "undo", "Undo")}
                  ${iconTool("redo", "redo", "Redo")}
                  ${iconTool("zoom-out", "zoom-out", "Zoom out")}
                  ${iconTool("zoom-in", "zoom-in", "Zoom in")}
                </span>
              </div>
              <div id="timeline-strip"></div>
              <div id="timeline-crop-editor" class="timeline-sound-editor" role="region" aria-label="Crop this clip" hidden>
                <strong>Crop this clip</strong>
                <small class="ui-hint">Drag the box or its corners on the picture. Only what's inside is shown. <span id="timeline-crop-info"></span></small>
                <label for="timeline-crop-lock"><input type="checkbox" id="timeline-crop-lock" checked /> Keep the output's shape</label>
                <div class="ui-toolbar ui-toolbar--compact ui-toolbar--touch">
                  <button type="button" id="timeline-crop-all" class="secondary outline" title="Crop every clip on the timeline like this one">Use on all clips</button>
                  <button type="button" id="timeline-crop-whole" class="secondary outline">Remove crop</button>
                  <button type="button" id="timeline-crop-size" class="secondary outline">Output size</button>
                  <button type="button" id="timeline-crop-done" class="secondary">Done</button>
                </div>
              </div>
              <div id="timeline-caption-editor" hidden></div>
              <div id="timeline-sound-editor" class="timeline-sound-editor" hidden>
                <strong id="timeline-sound-name"></strong>
                ${uiRangeField({ id: "timeline-sound-volume", label: "Volume", min: 0, max: 100, step: 1, value: 100, format: "{v}%" })}
                <div class="audio-mix-grid">
                  <label for="timeline-sound-at">Starts at<input type="text" id="timeline-sound-at" /></label>
                  ${uiNumberField({ id: "timeline-sound-fade-in", label: "Fade in", unit: "s", min: 0, step: 0.5, value: 0 })}
                  ${uiNumberField({ id: "timeline-sound-fade-out", label: "Fade out", unit: "s", min: 0, step: 0.5, value: 0 })}
                </div>
                <div class="ui-toolbar ui-toolbar--compact ui-toolbar--touch">
                  <button type="button" id="timeline-sound-to-playhead" class="secondary outline">Start at playhead</button>
                  <button type="button" id="timeline-sound-delete" class="secondary outline">${uiIcon("trash")}Remove</button>
                  <button type="button" id="timeline-sound-done" class="secondary">Done</button>
                </div>
              </div>
              <div class="ui-toolbar ui-toolbar--compact ui-toolbar--touch timeline-tools">
                ${tool("split", "scissors", "Split", "Split at the playhead")}
                ${tool("earlier", "arrow-left", "Earlier", "Move this clip earlier")}
                ${tool("later", "arrow-right", "Later", "Move this clip later")}
                ${tool("crop", "crop", "Crop", "Crop this clip")}
                ${tool("duplicate", "copy", "Duplicate")}
                ${tool("delete", "trash", "Delete")}
                ${tool("add", "plus", "Add clips")}
              </div>
              <input type="file" id="timeline-files" accept="video/*,.mp4,.mov,.webm,.mkv,.avi" multiple hidden />
              <p id="timeline-status" role="status" aria-live="polite"></p>
              <progress id="timeline-progress" max="1" hidden></progress>
              <button type="button" id="timeline-cancel" class="secondary outline ui-btn-sm" hidden>Cancel</button>
              <p id="timeline-current" class="ui-hint"></p>
              <p id="timeline-backup" class="ui-hint" role="status"></p>
              <small class="ui-hint">Scroll the strip to move through the video. Tap a clip, caption or sound, then drag its ends. Hold a clip or sound, then drag to move it. <kbd>Shift</kbd> slows any drag (touch: pull a clip's end down, then sideways).</small>
            </article>
            ${configCard({ id: "panel-timeline-captions", icon: "captions", title: "Captions", open: true }, /*html*/ `
              <small class="ui-hint">
                Transcribes the clips' own sound with Whisper, in your browser. Captions belong to their clip, so they
                follow every split, trim and move. Tap one under the clips to edit it, or drag its ends to retime it.
              </small>
              ${whisperSettings("timeline-caption")}
              ${whisperDownloadHint}
              <div class="ui-toolbar ui-toolbar--compact ui-toolbar--touch">
                <button type="button" id="timeline-caption-transcribe" class="secondary">${uiIcon("transcript")}Transcribe the clips</button>
                <button type="button" id="timeline-caption-add" class="secondary outline" title="Add a caption at the playhead">${uiIcon("plus")}Add at playhead</button>
              </div>
              <progress id="timeline-caption-progress" max="1" hidden></progress>
              <button type="button" id="timeline-caption-cancel" class="secondary outline ui-btn-sm" hidden>Cancel</button>
              <p class="ui-hint" id="timeline-caption-status" role="status"></p>
              <div id="timeline-caption-results" class="result-block" hidden>
                ${captionStyleFields("timeline-caption", "Burn captions into the exported video")}
                <span class="caption-shift ui-toolbar--touch" title="Move every caption earlier or later, if they lead or lag the speech">
                  Shift all by 0.05 s
                  <button type="button" id="timeline-caption-shift-earlier" class="secondary outline ui-btn-sm" title="All captions 0.05 s earlier" aria-label="All captions 0.05 s earlier">${uiIcon("prev")}</button>
                  <button type="button" id="timeline-caption-shift-later" class="secondary outline ui-btn-sm" title="All captions 0.05 s later" aria-label="All captions 0.05 s later">${uiIcon("next")}</button>
                </span>
              </div>`)}
            ${configCard({ icon: "music", title: "Sound", open: true }, /*html*/ `
              <div id="timeline-sound-controls">
                <small class="ui-hint">
                  Music or a voiceover, mixed with the clips. It stays at its time when you change the clips, and ends with the
                  video. Tap it under the clips for its volume and fades.
                </small>
                <div class="ui-toolbar ui-toolbar--compact ui-toolbar--touch">
                  <button type="button" id="timeline-sound-add" class="secondary" title="Add audio files at the playhead">${uiIcon("plus")}Add audio at playhead</button>
                </div>
                <input type="file" id="timeline-sound-files" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.opus,.aac,.weba" multiple hidden />
                <div id="timeline-sound-list" class="ui-chip-list" role="region" aria-label="Added audio"></div>
                ${uiRangeField({ id: "timeline-sound-clip-volume", label: "Volume of the clips' own sound", min: 0, max: 100, step: 1, value: 100, format: "{v}%" })}
              </div>`)}
            ${enhanceVoiceCard("timeline", {
              label: "Clean up the voices in the clips",
              note: "Each clip is cleaned up once, as a whole, and you hear the result here. Cutting afterwards needs no new pass. Added audio isn't changed.",
              after: /*html*/ `<progress id="timeline-enhance-progress" hidden></progress>
                  <p class="ui-hint" id="timeline-enhance-status" role="status"></p>`,
            })}
            </div>
            <div class="timeline-side settings-stack">
              <article class="info-card">
                <header class="card-header">Keep editing</header>
                <p class="ui-hint">Joins the clips at very high quality and opens them as one video, with narration, following a person and every other tool. Captions come along and stay editable; crops, added audio and voice cleanup are built in. The timeline stays here, so you can come back and change a cut.</p>
                <div class="ui-callout ui-callout--warn" id="timeline-reset-note" role="status" hidden>The timeline changed since you opened the editor. Continuing joins it again and resets caption edits made there, transcript cuts, added audio, trims, crop and size. Your other settings stay.</div>
                <button type="button" id="timeline-edit">Continue to edit</button>
              </article>
              ${configCard({ id: "panel-timeline-output", icon: "format", title: "Output settings" }, sequenceOutputFields("timeline"))}
              ${outputFolderCard("timeline")}
              <article class="info-card">
                <header class="card-header">Export</header>
                <fieldset id="timeline-export-options" class="ui-stack">
                  <div id="timeline-separate-row">
                    ${uiSwitch({ id: "timeline-separate", label: "Export each clip as its own file" })}
                  </div>
                  ${uiSwitch({ id: "timeline-copy", label: "Copy without re-encoding" })}
                  <small class="ui-hint">Fast, and keeps the original quality. Clips may start slightly early.</small>
                  <p id="timeline-copy-note" class="ui-hint" role="status" hidden></p>
                  <p id="timeline-copy-skips" class="ui-callout ui-callout--warn" role="status" hidden></p>
                </fieldset>
                <button type="button" id="timeline-export" class="outline ui-btn-block">Export video</button>
              </article>
              <article class="info-card" id="timeline-result" hidden>
                <header class="card-header">Processed video</header>
                <video id="timeline-output" controls playsinline preload="metadata"></video>
                <p id="timeline-result-info"></p>
                <a id="timeline-download" role="button" download><span id="timeline-download-label">Download video</span> ${saveTarget}</a>
                <ol id="timeline-files-list" class="ui-list section-results" hidden></ol>
              </article>
              <!-- The folder panel docks here while a file from the folder workspace is open (src/folderPanelDock.ts) -->
              <div class="folder-panel-slot" data-folder-panel-slot></div>
            </div>
          </div>
        </div>`;

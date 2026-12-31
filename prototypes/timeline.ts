// Prototype: is playback across cuts smooth enough (above all on a phone) to
// build a timeline editor on? See src/timelinePlayer.ts.
import "../src/style.css";
import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo,
} from "mediabunny";
import { createTimelinePlayer, type PlaybackReport, type TimelineSegment } from "../src/timelinePlayer";
import { uiButton, uiIcon, uiSwitch, type UiIconName } from "../src/uiKit";
import { formatTimecode } from "../src/uiTimeline";
import { inspectSequenceClip, type SequenceClip } from "../src/videoSequence";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PX_PER_SECOND = 48;
const MIN_PIECE = 0.1;
const LONG_SIDE = 1280;

const [stage, strip, blocks, status, verdict] =
  [$<HTMLCanvasElement>("stage"), $("strip"), $("blocks"), $("status"), $("verdict")];
const clips: SequenceClip[] = [];
let segments: TimelineSegment[] = [];
let lastReport: PlaybackReport | null = null;
let lastScroll = 0;
let busy = false;

const player = createTimelinePlayer({
  canvas: stage,
  onTime(time) {
    $("time").textContent = `${formatTimecode(time, 1)} / ${formatTimecode(player.getDuration(), 1)}`;
    strip.scrollLeft = time * PX_PER_SECOND;
    lastScroll = strip.scrollLeft;
    markCurrent();
  },
  onState(playing) {
    setButton(playButton, playing ? "pause" : "play", playing ? "Pause" : "Play");
  },
  onReport: showReport,
  onError: (error) => { status.textContent = `Problem: ${error instanceof Error ? error.message : String(error)}`; },
});

function setButton(button: HTMLButtonElement, icon: UiIconName, label: string) {
  button.innerHTML = `${uiIcon(icon)} ${label}`;
}
function iconButton(icon: UiIconName, label: string, onClick: () => void, className?: string) {
  const button = uiButton(label, onClick, className);
  setButton(button, icon, label);
  return button;
}

const playButton = iconButton("play", "Play", () => (player.isPlaying() ? player.pause() : void player.play()), "");
$("tools").append(
  playButton,
  iconButton("scissors", "Split", split),
  iconButton("arrow-left", "Earlier", () => move(-1)),
  iconButton("arrow-right", "Later", () => move(1)),
  iconButton("trash", "Delete", remove),
);
$("sources").append(
  iconButton("plus", "Add clips", () => $("files").click(), ""),
  iconButton("film", "Use sample clips", () => void work(async () => addFiles(await sampleClips()))),
  iconButton("zap", "Stress test", stressTest),
);
$("report-tools").append(iconButton("copy", "Copy results", () => void copyResults()));
$("options").innerHTML = uiSwitch({ id: "preload", label: "Get the next clip ready early (turn off to compare)", checked: true });
$<HTMLInputElement>("preload").addEventListener("change", (event) => {
  player.pause();
  player.setPreload((event.target as HTMLInputElement).checked ? 2 : 0);
});
$<HTMLInputElement>("files").addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = "";
  if (files.length) void work(() => addFiles(files));
});

async function work(task: () => Promise<void>) {
  if (busy) return;
  busy = true;
  player.pause();
  try {
    await task();
  } catch (error) {
    status.textContent = `Problem: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    busy = false;
  }
}

async function addFiles(files: File[]) {
  const problems: string[] = [];
  for (const [index, file] of files.entries()) {
    status.textContent = `Opening ${index + 1} of ${files.length}: ${file.name}`;
    try {
      const clip = await inspectSequenceClip(file, new AbortController().signal);
      if (!clips.length) sizeStage(clip);
      clips.push(clip);
      segments.push({ clip, start: clip.start, end: clip.end });
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  status.textContent = problems.join(" ") || `${clips.length} clip${clips.length === 1 ? "" : "s"} ready. Scroll the strip to move, then split, reorder or delete.`;
  if (segments.length) {
    $("editor").hidden = false;
    apply();
  }
}

/** The preview takes the first clip's shape, at no more than 1280 px on its long side. */
function sizeStage({ width, height }: SequenceClip) {
  const scale = Math.min(1, LONG_SIDE / Math.max(width, height));
  stage.width = Math.round(width * scale);
  stage.height = Math.round(height * scale);
}

// --- Editing ---

function apply(time = player.getTime()) {
  player.setSegments(segments);
  blocks.replaceChildren(...segments.map((segment, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.style.width = `${(segment.end - segment.start) * PX_PER_SECOND}px`;
    button.style.backgroundImage = `url(${segment.clip.thumbnail})`;
    button.setAttribute("aria-label", `Piece ${index + 1}: ${segment.clip.file.name}, ${formatTimecode(segment.start, 1)} to ${formatTimecode(segment.end, 1)}`);
    button.addEventListener("click", () => {
      const t = player.getOffsets()[index];
      if (player.indexAt(player.getTime()) !== index) void player.seek(t);
    });
    return button;
  }));
  void player.seek(time);
}

function markCurrent() {
  const current = player.indexAt(player.getTime());
  [...blocks.children].forEach((block, index) => block.setAttribute("aria-pressed", String(index === current)));
}

function split() {
  const index = player.indexAt(player.getTime());
  const segment = segments[index];
  const at = segment.start + player.getTime() - player.getOffsets()[index];
  if (at - segment.start < MIN_PIECE || segment.end - at < MIN_PIECE) {
    status.textContent = "Move the playhead further into the clip to split it.";
    return;
  }
  segments.splice(index, 1, { ...segment, end: at }, { ...segment, start: at });
  status.textContent = "Split at the playhead.";
  apply();
}

function move(by: number) {
  const index = player.indexAt(player.getTime());
  const to = index + by;
  if (to < 0 || to >= segments.length) return;
  [segments[index], segments[to]] = [segments[to], segments[index]];
  apply();
  void player.seek(player.getOffsets()[to]);
}

function remove() {
  if (segments.length < 2) {
    status.textContent = "Keep at least one piece.";
    return;
  }
  const index = player.indexAt(player.getTime());
  const start = player.getOffsets()[index];
  segments.splice(index, 1);
  apply(start);
}

/** Many short pieces in mixed order: the hardest case for playback. */
function stressTest() {
  if (!clips.length) {
    status.textContent = "Add clips first.";
    return;
  }
  const perClip = clips.map((clip) => {
    const pieces: TimelineSegment[] = [];
    for (let start = clip.start; clip.duration - start >= 0.75 && pieces.length < 6; start += 1.5) {
      pieces.push({ clip, start, end: Math.min(start + 1.5, clip.duration) });
    }
    return pieces.length ? pieces : [{ clip, start: clip.start, end: clip.duration }];
  });
  // Alternate between clips and take each clip's pieces backwards, so every cut is a real jump
  segments = [];
  while (perClip.some((pieces) => pieces.length)) {
    for (const pieces of perClip) {
      const piece = pieces.pop();
      if (piece) segments.push(piece);
    }
  }
  status.textContent = `Cut into ${segments.length} short pieces in mixed order. Press Play and let it finish.`;
  apply(0);
}

// The strip moves under a fixed playhead: any scroll the player didn't make is the user's
strip.addEventListener("scroll", () => {
  if (Math.abs(strip.scrollLeft - lastScroll) < 2) return;
  lastScroll = strip.scrollLeft;
  const time = strip.scrollLeft / PX_PER_SECOND;
  if (player.isPlaying()) player.pause();
  void player.seek(time);
});
strip.addEventListener("pointerdown", () => player.pause());

// --- Results ---

function showReport(report: PlaybackReport) {
  if (!report.cuts.length) return;
  lastReport = report;
  $("cuts").hidden = false;
  document.querySelector("#cuts tbody")!.replaceChildren(...report.cuts.map((cut) => {
    const row = document.createElement("tr");
    for (const text of [
      `${cut.index} to ${cut.index + 1}`,
      cut.missed ? "Never shown" : `${Math.round(cut.late)} ms`,
      `${Math.round(cut.gap)} ms`,
      cut.ready ? "Yes" : "No",
    ]) row.insertCell().textContent = text;
    return row;
  }));
  // Under ~3 screen refreshes isn't noticeable at a cut; past 100 ms it reads as a hitch
  const worst = Math.max(...report.cuts.map((cut) => cut.late));
  const missed = report.cuts.filter((cut) => cut.missed).length;
  const visible = report.cuts.filter((cut) => cut.late > 100 || cut.missed).length;
  const slow = report.behind / Math.max(1, report.shown) > 0.05;
  verdict.className = `ui-callout ui-callout--${visible || slow ? "danger" : worst > 50 ? "warn" : "success"}`;
  verdict.textContent = [
    visible ? `${visible} of ${report.cuts.length} cuts had a visible hitch.`
      : worst > 50 ? `All ${report.cuts.length} cuts were close to smooth.` : `All ${report.cuts.length} cuts were smooth.`,
    `Worst delay ${Math.round(worst)} ms.`,
    missed ? `${missed} pieces were never shown.` : "",
    report.stalls && (worst > 50 || slow) ? `The page itself was held up ${report.stalls} times, so keep it in front and try again.` : "",
    slow ? "Decoding also fell behind during the clips." : "",
  ].filter(Boolean).join(" ");
}

async function resultText() {
  const lines = [
    navigator.userAgent,
    `Screen ${screen.width}x${screen.height} @${devicePixelRatio}, preview ${stage.width}x${stage.height}, preload ${$<HTMLInputElement>("preload").checked ? "on" : "off"}`,
  ];
  for (const clip of clips) {
    const track = await clip.input.getPrimaryVideoTrack();
    const rate = track ? (await track.computePacketStats(100)).averagePacketRate : 0;
    const codec = track ? await track.getCodec() : "?";
    lines.push(`Clip ${clip.width}x${clip.height} ${codec} ${rate.toFixed(1)} fps ${clip.duration.toFixed(1)} s`);
  }
  if (lastReport) {
    lines.push(`Start ${Math.round(lastReport.startup)} ms, shown ${lastReport.shown}, skipped ${lastReport.skipped}, behind ${lastReport.behind}, longest screen stall ${Math.round(lastReport.stall)} ms, stalls ${lastReport.stalls}`);
    for (const cut of lastReport.cuts) {
      lines.push(`Cut ${cut.index}: late ${Math.round(cut.late)} ms, freeze ${Math.round(cut.gap)} ms, ready ${cut.ready}${cut.missed ? ", missed" : ""}`);
    }
  }
  return lines.join("\n");
}

async function copyResults() {
  try {
    await navigator.clipboard.writeText(await resultText());
    status.textContent = "Results copied.";
  } catch (error) {
    status.textContent = `Couldn't copy: ${error instanceof Error ? error.message : String(error)}`;
  }
}

// --- Sample clips: different shapes and pitches, with a frame counter so a stutter is easy to see ---

async function sampleClips() {
  const files: File[] = [];
  const specs = [
    { name: "blue", hue: 215, width: 1920, height: 1080, tone: 262 },
    { name: "green", hue: 140, width: 1080, height: 1920, tone: 330 },
    { name: "orange", hue: 25, width: 1920, height: 1080, tone: 392 },
  ];
  for (const [index, spec] of specs.entries()) {
    status.textContent = `Making sample clip ${index + 1} of ${specs.length}…`;
    files.push(await sampleClip(spec));
  }
  return files;
}

async function sampleClip({ name, hue, width, height, tone, fps = 30 }: { name: string; hue: number; width: number; height: number; tone: number; fps?: number }) {
  const mp4 = await canEncodeVideo("avc", { width, height, quality: QUALITY_HIGH }) && await canEncodeAudio("aac");
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  const ctx = canvas.getContext("2d")!;
  const target = new BufferTarget();
  const output = new Output({ target, format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat() });
  const video = new CanvasSource(canvas, { codec: mp4 ? "avc" : "vp8", quality: QUALITY_HIGH, keyFrameInterval: 2 });
  const sound = new AudioBufferSource({ codec: mp4 ? "aac" : "opus", bitrate: 128_000 });
  output.addVideoTrack(video);
  output.addAudioTrack(sound);
  await output.start();
  const seconds = 6;
  const buffer = new AudioBuffer({ numberOfChannels: 1, sampleRate: 48000, length: seconds * 48000 });
  buffer.getChannelData(0).forEach((_, i, data) => { data[i] = 0.12 * Math.sin((2 * Math.PI * tone * i) / 48000); });
  const addSound = sound.add(buffer).then(() => sound.close());
  for (let frame = 0; frame < seconds * fps; frame++) {
    ctx.fillStyle = `hsl(${hue} 60% 32%)`;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(((frame * 16) % (width + 80)) - 80, height * 0.7, 80, height * 0.12);
    ctx.font = `600 ${Math.min(width, height) * 0.2}px system-ui`;
    ctx.textAlign = "center";
    ctx.fillText(`${name} ${frame}`, width / 2, height / 2);
    await video.add(frame / fps, 1 / fps);
  }
  video.close();
  await addSound;
  await output.finalize();
  return new File([target.buffer!], `${name}.${mp4 ? "mp4" : "webm"}`, { type: mp4 ? "video/mp4" : "video/webm" });
}

// For automated checks
Object.assign(window, { timelinePrototype: { player, resultText, sampleClip, getSegments: () => segments, addFiles } });

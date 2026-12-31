// Result UI shared by the video and audio exports: file names for the whole
// edit or per section, and the "one file or several" result display
// (one file on the big Download button; several as a ZIP on it plus a row per
// section to play or save).
import { formatBytes } from "./shared";
import { sectionFileLabel, type TrimRange } from "./trimController";
import { formatTimecode } from "./uiTimeline";
import { uiIcon } from "./uiKit";
import { zipStore } from "./zip";

/** One finished export: the whole edit (`index` -1) or one section. */
export interface SectionExport {
  blob: Blob;
  data: Uint8Array;
  ext: string;
  /** The section's range (with its label) for a per-section file. */
  range: TrimRange | null;
  index: number;
  /** The file it came from, when the exports come from several. */
  source?: string;
}

/** A file name without its extension. */
export function baseName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * base_web_export.ext for the whole edit; base_section02.ext per section, or
 * base_section02_Intro-shot.ext when the section has a label.
 */
export function exportFileName(base: string, result: SectionExport, bySection: boolean, noun = "section"): string {
  if (!bySection) return `${base}_web_export.${result.ext}`;
  const label = sectionFileLabel(result.range?.label);
  return `${result.source ? baseName(result.source) : base}_${noun}${String(result.index + 1).padStart(2, "0")}${label ? `_${label}` : ""}.${result.ext}`;
}

export interface ShowSectionExportsOptions {
  results: SectionExport[];
  sourceName: string;
  /** Per-section naming (one section on its own, or separate files). */
  bySection: boolean;
  /** The big Download button and the element holding its text. */
  anchor: HTMLAnchorElement;
  anchorLabel: HTMLElement;
  /** Its text for a single file, e.g. "Download Processed Video". */
  singleLabel: string;
  /** What one file holds. Default "section". */
  noun?: string;
  sizeTag: HTMLElement;
  /** `.ui-list` for the per-section rows (hidden for a single file). */
  list: HTMLElement;
  /** Player for the result; a row's Play loads its section here. */
  player: HTMLMediaElement;
  /** Object URLs made here are pushed so the caller can revoke them next time. */
  urls: string[];
}

/** Fills the result UI. Returns the single file (for sharing), or null for a ZIP. */
export function showSectionExports(o: ShowSectionExportsOptions): { blob: Blob; name: string } | null {
  o.urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  const objectUrl = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    o.urls.push(url);
    return url;
  };
  const base = baseName(o.sourceName);
  const noun = o.noun ?? "section";
  const name = (r: SectionExport) => exportFileName(base, r, o.bySection, noun);

  o.list.replaceChildren();
  o.list.hidden = o.results.length < 2;
  o.player.src = objectUrl(o.results[0].blob);

  if (o.results.length === 1) {
    const file = { blob: o.results[0].blob, name: name(o.results[0]) };
    o.anchor.href = o.player.src;
    o.anchor.download = file.name;
    o.anchorLabel.textContent = o.singleLabel;
    o.sizeTag.textContent = `Size: ${formatBytes(file.blob.size)}`;
    return file;
  }

  const zip = zipStore(o.results.map((r) => ({ name: name(r), data: r.data })));
  o.anchor.href = objectUrl(zip);
  o.anchor.download = `${base}_${noun}s.zip`;
  o.anchorLabel.textContent = `Download ${o.results.length} ${noun[0].toUpperCase()}${noun.slice(1)}s (ZIP)`;
  o.sizeTag.textContent = `Size: ${formatBytes(zip.size)}`;
  for (const r of o.results) {
    const url = objectUrl(r.blob);
    const range = r.range!;
    const row = document.createElement("li");
    row.className = "ui-list-row";
    const text = document.createElement("span");
    text.className = "ui-list-main section-results-label";
    text.textContent = `${r.index + 1}. ${r.source ? `${r.source} · ` : ""}${range.label ? `${range.label} · ` : ""}${formatTimecode(range.start)} – ${formatTimecode(range.end)} · ${formatBytes(r.blob.size)}`;
    const play = document.createElement("button");
    play.type = "button";
    play.className = "secondary outline ui-btn-sm";
    play.innerHTML = `${uiIcon("play")}Play`;
    play.setAttribute("aria-label", `Play ${noun} ${r.index + 1}`);
    play.addEventListener("click", () => {
      o.player.src = url;
      void o.player.play();
    });
    const save = document.createElement("a");
    save.role = "button";
    save.className = "secondary outline ui-btn-sm";
    save.href = url;
    save.download = name(r);
    save.innerHTML = `${uiIcon("download")}Download`;
    save.setAttribute("aria-label", `Download ${noun} ${r.index + 1}`);
    const actions = document.createElement("div");
    actions.className = "ui-list-actions ui-toolbar--touch";
    actions.append(play, save);
    row.append(text, actions);
    o.list.append(row);
  }
  return null;
}

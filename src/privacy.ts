// Privacy pass: find identifying metadata in a source file and strip it from
// exports by default.
//
// Images are always re-encoded through a canvas, which writes no EXIF/XMP, so
// image exports are always clean. Video and audio exports go through Mediabunny,
// which copies the input's metadata tags (including raw location and device
// tags) unless told otherwise; `privacyTags()` gives the `tags` option for that.
import type { MetadataTags } from "mediabunny";

const STORAGE_KEY = "privacy-keep-metadata";
const switches = new Set<HTMLInputElement>();
const listeners = new Set<(strip: boolean) => void>();

function readKeep(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

let strip = !readKeep();

/** Whether exports should drop source metadata (the default). */
export function isMetadataStripped(): boolean {
  return strip;
}

export function setMetadataStripped(value: boolean) {
  strip = value;
  try {
    if (value) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* storage unavailable: keep the choice for this session only */
  }
  for (const input of switches) input.checked = value;
  for (const fn of listeners) fn(value);
}

/** Keeps a "Remove metadata" switch in sync with the shared setting (every workspace shows one). */
export function bindPrivacySwitch(input: HTMLInputElement, onChange?: (strip: boolean) => void) {
  input.checked = strip;
  switches.add(input);
  if (onChange) listeners.add(onChange);
  input.addEventListener("change", () => setMetadataStripped(input.checked));
}

/** Mediabunny `Conversion` `tags` option: no tags when stripping, otherwise the default copy. */
export function privacyTags(): MetadataTags | undefined {
  return strip ? {} : undefined;
}

/** Tags to write when building an output by hand (composed outputs): none, or the input's minus creation time. */
export function privacyOutputTags(inputTags: MetadataTags): MetadataTags {
  if (strip) return {};
  const { creationTime: _creationTime, ...rest } = inputTags;
  return rest;
}

// --- Finding metadata in sources ---

/** Human-readable categories of identifying metadata, e.g. "GPS location", "Device make/model". */
export type PrivacyFinding = string;

const LOCATION = "GPS location";
const DEVICE = "Device make/model";
const DATE = "Capture date";
const SOFTWARE = "Software / editing history";
const AUTHOR = "Author / copyright";
const DESCRIPTIVE = "Title, artist or comments";
const ARTWORK = "Embedded artwork";
const XMP = "XMP metadata";
const IPTC = "IPTC metadata";
const OTHER_EXIF = "Other EXIF data";
const OTHER_TAGS = "Other container tags";

/** Sorted, de-duplicated findings. */
function finish(found: Set<string>): PrivacyFinding[] {
  const order = [LOCATION, DEVICE, DATE, AUTHOR, SOFTWARE, DESCRIPTIVE, ARTWORK, XMP, IPTC, OTHER_EXIF, OTHER_TAGS];
  return order.filter((x) => found.has(x));
}

const RAW_PATTERNS: [RegExp, string][] = [
  [/location|iso6709|gps|©xyz|xyz$/i, LOCATION],
  [/make|model|©mak|©mod|camera|device/i, DEVICE],
  [/creation|date|time|©day/i, DATE],
  [/software|encoder|©swr|©too|handler|vendor/i, SOFTWARE],
  [/author|artist|copyright|©aut|©cpy|©art|owner/i, AUTHOR],
];

/** Findings from Mediabunny metadata tags (video and audio containers). */
export function findingsFromTags(tags: MetadataTags): PrivacyFinding[] {
  const found = new Set<string>();
  if (tags.creationTime || tags.date) found.add(DATE);
  if (tags.title || tags.description || tags.comment || tags.album || tags.lyrics || tags.genre) found.add(DESCRIPTIVE);
  if (tags.artist || tags.albumArtist) found.add(AUTHOR);
  if (tags.images?.length) found.add(ARTWORK);
  for (const key of Object.keys(tags.raw ?? {})) {
    const match = RAW_PATTERNS.find(([re]) => re.test(key));
    // Encoder strings ("Lavf…", "mediabunny") are not personal; flag them as software only
    found.add(match ? match[1] : OTHER_TAGS);
  }
  return finish(found);
}

// EXIF tag ids worth naming
const EXIF_MAKE = 0x010f;
const EXIF_MODEL = 0x0110;
const EXIF_SOFTWARE = 0x0131;
const EXIF_DATETIME = 0x0132;
const EXIF_ARTIST = 0x013b;
const EXIF_COPYRIGHT = 0x8298;
const EXIF_SUB_IFD = 0x8769;
const EXIF_GPS_IFD = 0x8825;
const EXIF_DATETIME_ORIGINAL = 0x9003;
const EXIF_LENS_MODEL = 0xa434;
const EXIF_BODY_SERIAL = 0xa431;

/** Reads the IFDs of a TIFF/EXIF block (starting at the "II"/"MM" header) and adds findings. */
export function scanExif(view: DataView, start: number, found: Set<string>) {
  if (start + 8 > view.byteLength) return;
  const order = view.getUint16(start);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return;
  const u16 = (o: number) => view.getUint16(o, little);
  const u32 = (o: number) => view.getUint32(o, little);
  let any = false;
  const before = found.size;
  const visited = new Set<number>();
  const readIfd = (offset: number, isGps: boolean) => {
    const at = start + offset;
    if (offset === 0 || visited.has(at) || at + 2 > view.byteLength) return;
    visited.add(at);
    const count = u16(at);
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      if (entry + 12 > view.byteLength) return;
      const tag = u16(entry);
      any = true;
      if (isGps) {
        // GPSLatitude / GPSLongitude (anything beyond the version tag counts)
        if (tag !== 0) found.add(LOCATION);
        continue;
      }
      if (tag === EXIF_MAKE || tag === EXIF_MODEL || tag === EXIF_LENS_MODEL || tag === EXIF_BODY_SERIAL) found.add(DEVICE);
      else if (tag === EXIF_SOFTWARE) found.add(SOFTWARE);
      else if (tag === EXIF_DATETIME || tag === EXIF_DATETIME_ORIGINAL) found.add(DATE);
      else if (tag === EXIF_ARTIST || tag === EXIF_COPYRIGHT) found.add(AUTHOR);
      else if (tag === EXIF_SUB_IFD) readIfd(u32(entry + 8), false);
      else if (tag === EXIF_GPS_IFD) readIfd(u32(entry + 8), true);
    }
  };
  readIfd(u32(start + 4), false);
  if (any && found.size === before) found.add(OTHER_EXIF);
}

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, Math.min(bytes.length, at + length)));

function scanJpeg(bytes: Uint8Array, view: DataView, found: Set<string>) {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return;
    const marker = bytes[at + 1];
    if (marker === 0xda || marker === 0xd9) return; // image data starts
    const length = view.getUint16(at + 2);
    const body = at + 4;
    if (marker === 0xe1) {
      if (ascii(bytes, body, 6) === "Exif\0\0") scanExif(view, body + 6, found);
      else if (ascii(bytes, body, 28) === "http://ns.adobe.com/xap/1.0/") found.add(XMP);
    } else if (marker === 0xed && ascii(bytes, body, 13) === "Photoshop 3.0") {
      found.add(IPTC);
    }
    at += 2 + length;
  }
}

function scanPng(bytes: Uint8Array, view: DataView, found: Set<string>) {
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const type = ascii(bytes, at + 4, 4);
    const body = at + 8;
    if (type === "eXIf") scanExif(view, body, found);
    else if (type === "tIME") found.add(DATE);
    else if (type === "iTXt" || type === "tEXt" || type === "zTXt") {
      const keyword = ascii(bytes, body, Math.min(length, 80)).split("\0")[0];
      if (keyword === "XML:com.adobe.xmp") found.add(XMP);
      else if (/author|copyright/i.test(keyword)) found.add(AUTHOR);
      else if (/software/i.test(keyword)) found.add(SOFTWARE);
      else if (/creation time|date/i.test(keyword)) found.add(DATE);
      else found.add(DESCRIPTIVE);
    }
    // Metadata may also follow the image data, so keep walking chunks to the end
    at = body + length + 4;
  }
}

function scanWebp(bytes: Uint8Array, view: DataView, found: Set<string>) {
  let at = 12;
  while (at + 8 <= bytes.length) {
    const type = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const body = at + 8;
    if (type === "EXIF") scanExif(view, ascii(bytes, body, 6) === "Exif\0\0" ? body + 6 : body, found);
    else if (type === "XMP ") found.add(XMP);
    at = body + length + (length & 1);
  }
}

/**
 * Scans an image file's bytes for EXIF, GPS, XMP and IPTC blocks (JPEG, PNG, WebP).
 * Returns null for formats it can't read (HEIC, AVIF, GIF, …).
 */
export function findingsFromImageBytes(buffer: ArrayBuffer): PrivacyFinding[] | null {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const found = new Set<string>();
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) scanJpeg(bytes, view, found);
    else if (ascii(bytes, 1, 3) === "PNG") scanPng(bytes, view, found);
    else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") scanWebp(bytes, view, found);
    else return null;
  } catch {
    /* truncated or malformed: report what was found so far */
  }
  return finish(found);
}

/** Reads an image file and scans it. PNG and WebP may keep metadata after the pixels, so the whole file is read (images are small). */
export async function findingsFromImageFile(file: Blob): Promise<PrivacyFinding[] | null> {
  return findingsFromImageBytes(await file.arrayBuffer());
}

/**
 * Text for a workspace's privacy hint.
 * `canKeep` is false for images, whose exports are always re-encoded without metadata.
 */
export function describeFindings(findings: PrivacyFinding[] | null | "unscanned", canKeep: boolean): string {
  if (findings === null) return "Checking the source for metadata…";
  if (findings === "unscanned") return "This format isn't scanned for metadata. Image exports are re-encoded without it.";
  const list = findings.join(", ");
  if (!findings.length) return "No identifying metadata found in the source.";
  if (!canKeep) return `Found: ${list}. Image exports are re-encoded without it.`;
  return strip ? `Found: ${list}. Removed on export.` : `Found: ${list}. Kept on export.`;
}

/** Batch workspaces: binds the switch and keeps a generic hint (files are not scanned one by one). */
export function bindBatchPrivacy(input: HTMLInputElement | null, hint: HTMLElement | null) {
  const show = (on: boolean) => {
    if (hint) hint.textContent = on ? "Location, device, date and other tags are removed from every file." : "Each file keeps its metadata tags.";
  };
  if (input) bindPrivacySwitch(input, show);
  show(strip);
}

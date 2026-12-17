// In-browser OCR with PaddleOCR (PP-OCRv5 mobile) on onnxruntime-web.
//
// Two small models, downloaded on first use and cached (see onnxRuntime.ts):
//  - Detection (DB): a per-pixel text probability map. Connected regions above
//    a threshold become line boxes. Boxes are axis-aligned, which suits
//    screenshots and scans; strongly tilted text in photos is out of scope.
//  - Recognition (SVTR + CTC): each line crop, scaled to 48 px high, becomes
//    characters from the model's dictionary.
// Pre- and post-processing follow PaddleOCR's defaults (BGR input, thresholds
// 0.3 / 0.6, unclip ratio 1.5, lines scoring under 0.5 dropped).

import { getModelSession, getOrtBackend, type ModelProgress, type OnnxModel } from "./onnxRuntime";

export type OcrBox = { x: number; y: number; width: number; height: number };

/** One line of recognized text, in source-image pixels. */
export type OcrLine = OcrBox & { text: string; score: number };

// PP-OCRv5 mobile detection (shared by every language), exported to ONNX for
// the WebNN browser samples. Apache-2.0. https://huggingface.co/webnn/PP-OCRv5-ONNX
const DET_MODEL: OnnxModel = {
  label: "PP-OCRv5 text detection",
  url: "https://huggingface.co/webnn/PP-OCRv5-ONNX/resolve/006b4419a415072fbb16a1d7d0d8548f789a8fae/ch_PP-OCRv5_det.onnx",
  bytes: 4_748_769,
};

// en_PP-OCRv5_mobile_rec and its dictionary. Apache-2.0.
// https://huggingface.co/monkt/paddleocr-onnx
const REC_BASE =
  "https://huggingface.co/monkt/paddleocr-onnx/resolve/7b02d0a30a07ba2b92ad1ff5a8941ae2c633de65/languages/english/";
const REC_MODEL: OnnxModel = {
  label: "PP-OCRv5 English recognition",
  url: `${REC_BASE}rec.onnx`,
  bytes: 7_830_888,
};
const DICT_URL = `${REC_BASE}dict.txt`;

/** Total first-use download, for UI copy. */
export const OCR_DOWNLOAD_BYTES = DET_MODEL.bytes + REC_MODEL.bytes;

/** "webgpu" when a GPU adapter is available, otherwise the slower CPU fallback. */
export const getOcrBackend = getOrtBackend;

const DET_MAX_SIDE = 2048;
const DET_THRESHOLD = 0.3;
const BOX_THRESHOLD = 0.6;
const UNCLIP_RATIO = 1.5;
const MIN_BOX_SIDE = 3;
const MAX_CANDIDATES = 1000;
const DET_MEAN = [0.485, 0.456, 0.406];
const DET_STD = [0.229, 0.224, 0.225];

const REC_HEIGHT = 48;
/** Batches are padded to at least this width, as in PaddleOCR (rec_image_shape 3×48×320). */
const REC_MIN_BATCH_WIDTH = 320;
const REC_MAX_WIDTH = 3200;
const REC_BATCH = 8;
const DROP_SCORE = 0.5;

let dictionaryPromise: Promise<string[]> | null = null;

/** The recognizer's classes: blank (index 0), the dictionary, then a space. */
function loadDictionary() {
  dictionaryPromise ??= fetch(DICT_URL).then(async (res) => {
    if (!res.ok) throw new Error(`OCR dictionary download failed (HTTP ${res.status})`);
    const chars = (await res.text()).split(/\r?\n/);
    if (chars.at(-1) === "") chars.pop();
    return [...chars, " "];
  });
  dictionaryPromise.catch(() => (dictionaryPromise = null));
  return dictionaryPromise;
}

/** Downloads (or reads from cache) and initializes both models. */
async function loadOcr(onProgress: ModelProgress) {
  const total = OCR_DOWNLOAD_BYTES;
  const det = await getModelSession(DET_MODEL, (message, fraction) =>
    onProgress(`Text detection: ${message}`, fraction === undefined ? undefined : (fraction * DET_MODEL.bytes) / total),
  );
  const rec = await getModelSession(REC_MODEL, (message, fraction) =>
    onProgress(
      `Text recognition: ${message}`,
      fraction === undefined ? undefined : (DET_MODEL.bytes + fraction * REC_MODEL.bytes) / total,
    ),
  );
  const dictionary = await loadDictionary();
  return { ort: det.ort, det: det.session, rec: rec.session, dictionary };
}

type Ort = Awaited<ReturnType<typeof loadOcr>>["ort"];
type Session = Awaited<ReturnType<typeof loadOcr>>["det"];

function readPixels(source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

/** Finds text line boxes, in source pixels. */
async function detectBoxes(ort: Ort, session: Session, source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, DET_MAX_SIDE / Math.max(width, height));
  const dw = Math.max(32, Math.round((width * scale) / 32) * 32);
  const dh = Math.max(32, Math.round((height * scale) / 32) * 32);
  const pixels = readPixels(source, 0, 0, width, height, dw, dh);
  const plane = dw * dh;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    // BGR planes, ImageNet mean/std (as PaddleOCR applies them to its BGR image)
    input[i] = (pixels[i * 4 + 2] / 255 - DET_MEAN[0]) / DET_STD[0];
    input[plane + i] = (pixels[i * 4 + 1] / 255 - DET_MEAN[1]) / DET_STD[1];
    input[2 * plane + i] = (pixels[i * 4] / 255 - DET_MEAN[2]) / DET_STD[2];
  }
  const feeds = { [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, dh, dw]) };
  const output = (await session.run(feeds))[session.outputNames[0]];
  const [, , mh, mw] = output.dims as number[];
  const prob = (await output.getData()) as Float32Array;
  output.dispose?.();

  // Connected regions (8-neighbour) of the thresholded map
  const seen = new Uint8Array(mw * mh);
  const stack = new Int32Array(mw * mh);
  const sx = width / mw;
  const sy = height / mh;
  const boxes: OcrBox[] = [];
  let candidates = 0;
  for (let seed = 0; seed < mw * mh && candidates < MAX_CANDIDATES; seed++) {
    if (seen[seed] || prob[seed] <= DET_THRESHOLD) continue;
    candidates++;
    let top = 0;
    stack[top++] = seed;
    seen[seed] = 1;
    let minX = mw;
    let maxX = 0;
    let minY = mh;
    let maxY = 0;
    while (top) {
      const at = stack[--top];
      const x = at % mw;
      const y = (at - x) / mw;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= mh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= mw) continue;
          const next = ny * mw + nx;
          if (!seen[next] && prob[next] > DET_THRESHOLD) {
            seen[next] = 1;
            stack[top++] = next;
          }
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (Math.min(w, h) < MIN_BOX_SIDE) continue;
    // Box score: mean probability inside the box (PaddleOCR's "fast" score)
    let sum = 0;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) sum += prob[y * mw + x];
    if (sum / (w * h) < BOX_THRESHOLD) continue;
    // The map marks a shrunken text core; grow it back (DB "unclip")
    const grow = (w * h * UNCLIP_RATIO) / (2 * (w + h));
    if (Math.min(w, h) + 2 * grow < MIN_BOX_SIDE + 2) continue;
    const x0 = Math.max(0, Math.round((minX - grow) * sx));
    const y0 = Math.max(0, Math.round((minY - grow) * sy));
    const x1 = Math.min(width, Math.round((maxX + 1 + grow) * sx));
    const y1 = Math.min(height, Math.round((maxY + 1 + grow) * sy));
    if (x1 - x0 >= 1 && y1 - y0 >= 1) boxes.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  }
  return boxes;
}

/** CTC greedy decode of one [steps × classes] block. */
function decode(data: Float32Array, offset: number, steps: number, classes: number, dictionary: string[]) {
  let text = "";
  let scoreSum = 0;
  let kept = 0;
  let last = 0;
  for (let t = 0; t < steps; t++) {
    const row = offset + t * classes;
    let best = 0;
    let bestProb = data[row];
    for (let c = 1; c < classes; c++) {
      if (data[row + c] > bestProb) {
        bestProb = data[row + c];
        best = c;
      }
    }
    if (best !== 0 && best !== last) {
      text += dictionary[best - 1] ?? "";
      scoreSum += bestProb;
      kept++;
    }
    last = best;
  }
  return { text: text.trim(), score: kept ? scoreSum / kept : 0 };
}

/**
 * Reads the text in `source` (width × height pixels). Lines come back in
 * reading order (see `groupRows`), in source pixels.
 */
export async function readText(
  source: CanvasImageSource,
  width: number,
  height: number,
  onProgress: ModelProgress = () => {},
): Promise<OcrLine[]> {
  const { ort, det, rec, dictionary } = await loadOcr(onProgress);
  onProgress("Finding text…");
  const boxes = await detectBoxes(ort, det, source, width, height);
  const lines: OcrLine[] = [];
  // Similar aspect ratios share a batch, so little of each is padding
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].width / boxes[a].height - boxes[b].width / boxes[b].height);
  for (let start = 0; start < order.length; start += REC_BATCH) {
    onProgress(`Reading text… ${start} of ${order.length} lines`, start / order.length);
    const batch = order.slice(start, start + REC_BATCH).map((i) => boxes[i]);
    const widths = batch.map((b) =>
      Math.min(REC_MAX_WIDTH, Math.max(8, Math.ceil((REC_HEIGHT * b.width) / b.height))),
    );
    const batchWidth = Math.max(REC_MIN_BATCH_WIDTH, ...widths);
    const plane = REC_HEIGHT * batchWidth;
    // Zero (mid-grey after normalization) pads each crop on the right
    const input = new Float32Array(batch.length * 3 * plane);
    batch.forEach((box, n) => {
      const w = widths[n];
      const pixels = readPixels(source, box.x, box.y, box.width, box.height, w, REC_HEIGHT);
      const base = n * 3 * plane;
      for (let y = 0; y < REC_HEIGHT; y++) {
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          const at = base + y * batchWidth + x;
          input[at] = pixels[p + 2] / 127.5 - 1; // B
          input[at + plane] = pixels[p + 1] / 127.5 - 1; // G
          input[at + 2 * plane] = pixels[p] / 127.5 - 1; // R
        }
      }
    });
    const feeds = { [rec.inputNames[0]]: new ort.Tensor("float32", input, [batch.length, 3, REC_HEIGHT, batchWidth]) };
    const output = (await rec.run(feeds))[rec.outputNames[0]];
    const [, steps, classes] = output.dims as number[];
    const data = (await output.getData()) as Float32Array;
    output.dispose?.();
    batch.forEach((box, n) => {
      const { text, score } = decode(data, n * steps * classes, steps, classes, dictionary);
      if (text && score >= DROP_SCORE) lines.push({ ...box, text, score });
    });
  }
  return groupRows(lines).flat();
}

/**
 * Groups boxes into rows (top to bottom), each sorted left to right. A box
 * joins a row when it overlaps the row's first box by half its height or more.
 */
export function groupRows<T extends OcrBox>(items: T[]): T[][] {
  const sorted = [...items].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));
  const rows: { top: number; bottom: number; items: T[] }[] = [];
  for (const item of sorted) {
    const row = rows.find((r) => {
      const overlap = Math.min(item.y + item.height, r.bottom) - Math.max(item.y, r.top);
      return overlap >= 0.5 * Math.min(item.height, r.bottom - r.top);
    });
    if (row) row.items.push(item);
    else rows.push({ top: item.y, bottom: item.y + item.height, items: [item] });
  }
  return rows.sort((a, b) => a.top - b.top).map((r) => r.items.sort((a, b) => a.x - b.x));
}

/**
 * Plain text for lines: rows on separate lines; boxes in a row joined by a
 * space, or by a tab across a wide gap (columns paste into spreadsheets).
 */
export function linesToText(lines: OcrLine[]): string {
  return groupRows(lines)
    .map((row) =>
      row
        .map((line, i) => {
          if (!i) return line.text;
          const prev = row[i - 1];
          const gap = line.x - (prev.x + prev.width);
          return (gap > 2 * Math.min(line.height, prev.height) ? "\t" : " ") + line.text;
        })
        .join(""),
    )
    .join("\n");
}

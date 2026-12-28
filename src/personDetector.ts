// Finds people in a frame with MediaPipe's Object Detector (EfficientDet-Lite0,
// limited to "person"), run locally. Everything loads on first use: the JS is a
// lazy chunk, its WASM runtime comes from jsDelivr (pinned to the installed
// version) and the 7 MB model from Google's model storage, kept in the Cache API.
//
// Privacy: @mediapipe/tasks-vision is pinned to 0.10.35 on purpose. From 1.0 the
// library sends usage metrics to Google with no public way to turn that off, and
// this app promises that nothing about your files leaves the browser. Check for
// that before updating it (package.json's update-libs script skips it).

import { logger } from "./logger";
import { fetchModel, type ModelProgress } from "./onnxRuntime";

/** Keep in step with package.json. */
const MEDIAPIPE_VERSION = "0.10.35";
const MODEL = {
  label: "person detection",
  url: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
  bytes: 7_254_339,
};
const MIN_SCORE = 0.35;
const MAX_PEOPLE = 12;

/** A person in a frame; coordinates are fractions (0–1) of the frame. */
export interface PersonBox {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
}

export type DetectPeople = (frame: HTMLCanvasElement | OffscreenCanvas) => PersonBox[];

let detector: Promise<DetectPeople> | null = null;

async function load(onProgress: ModelProgress): Promise<DetectPeople> {
  const [{ FilesetResolver, ObjectDetector }, model] = await Promise.all([
    import("@mediapipe/tasks-vision"),
    fetchModel(MODEL, onProgress),
  ]);
  onProgress("Preparing person detection…");
  const fileset = await FilesetResolver.forVisionTasks(
    `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
  );
  const create = (delegate: "GPU" | "CPU") =>
    ObjectDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: "IMAGE",
      categoryAllowlist: ["person"],
      scoreThreshold: MIN_SCORE,
      maxResults: MAX_PEOPLE,
    });

  const started = performance.now();
  let device = "GPU";
  let task: Awaited<ReturnType<typeof create>>;
  try {
    task = await create("GPU");
  } catch (err) {
    logger.warn("🧍 Person detection can't use the GPU, using the CPU:", err);
    device = "CPU";
    task = await create("CPU");
  }
  logger.log(`🧍 Person detection ready on ${device} in ${((performance.now() - started) / 1000).toFixed(1)}s.`);

  return (frame) =>
    task.detect(frame as HTMLCanvasElement).detections.flatMap((d) =>
      d.boundingBox
        ? [{
            x: d.boundingBox.originX / frame.width,
            y: d.boundingBox.originY / frame.height,
            width: d.boundingBox.width / frame.width,
            height: d.boundingBox.height / frame.height,
            score: d.categories[0]?.score ?? 0,
          }]
        : [],
    );
}

/** Loads the detector (downloading on first use); later calls reuse it. */
export function getPersonDetector(onProgress: ModelProgress = () => {}): Promise<DetectPeople> {
  if (!detector) {
    detector = load(onProgress);
    // Let a failed load be retried next time
    detector.catch(() => (detector = null));
  }
  return detector;
}

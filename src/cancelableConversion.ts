// Cancels a Mediabunny conversion without leaking video frames.
//
// Conversion.cancel() closes the encoder right away, even while a frame is still
// on its way into it. With a target frame rate set, that late frame is then stored
// for repeating after the cleanup already ran, and is never closed ("A VideoSample
// was garbage collected without first being closed"). Pausing first lets the frame
// in progress finish, so nothing is in flight when the conversion is canceled.

import type { Conversion } from "mediabunny";

/** Runs `conversion`; aborting `signal` stops it after the current frame and rejects with the abort reason. */
export async function executeCancelable(conversion: Conversion, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await conversion.execute({ pauseSignal: signal });
  if (!signal.aborted) return;
  await conversion.cancel(); // does nothing if it had already finished
  signal.throwIfAborted();
}

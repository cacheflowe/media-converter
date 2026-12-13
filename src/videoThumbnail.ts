import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from "mediabunny";

function renderThumbnail(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
) {
  if (!width || !height) throw new Error("The video has no frame dimensions.");
  const scale = Math.min(1, 160 / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("A canvas is required for video thumbnails.");
  draw(ctx, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7);
}

/** Decode one frame, falling back to native playback for codecs that are only
 * available to the browser's media player. Always release decoders and files. */
export function createVideoThumbnail(file: File, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    let done = false;
    let input: Input | null = null;
    let video: HTMLVideoElement | null = null;
    let url: string | null = null;
    const timer = setTimeout(() => finish(new DOMException("Video thumbnail timed out.", "TimeoutError")), 8000);
    const onAbort = () => finish(signal?.reason ?? new DOMException("Thumbnail canceled.", "AbortError"));
    signal?.addEventListener("abort", onAbort, { once: true });

    function disposeInput() {
      input?.dispose();
      input = null;
    }

    function finish(error: unknown, thumbnail?: string) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      disposeInput();
      if (video) {
        video.onloadeddata = video.onseeked = video.onerror = null;
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      if (url) URL.revokeObjectURL(url);
      if (thumbnail) resolve(thumbnail);
      else reject(error);
    }

    function nativeThumbnail(decodeError: unknown) {
      const player = document.createElement("video");
      video = player;
      player.muted = true;
      player.playsInline = true;
      player.preload = "auto";
      const capture = () => {
        try {
          const thumbnail = renderThumbnail(player.videoWidth, player.videoHeight,
            (ctx, width, height) => ctx.drawImage(player, 0, 0, width, height));
          finish(null, thumbnail);
        } catch (error) {
          finish(error);
        }
      };
      player.onloadeddata = () => {
        player.onloadeddata = null;
        const time = Number.isFinite(player.duration) ? Math.min(0.1, player.duration / 2) : 0;
        if (time > 0) {
          try { player.currentTime = time; } catch (error) { finish(error); }
        } else capture();
      };
      player.onseeked = capture;
      player.onerror = () => finish(new Error(
        `This browser cannot decode a thumbnail for "${file.name}". ${player.error?.message ?? ""}`,
        { cause: decodeError },
      ));
      url = URL.createObjectURL(file);
      player.src = url;
    }

    async function decode() {
      try {
        const source = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
        input = source;
        const track = await source.getPrimaryVideoTrack();
        if (done) return;
        if (!track || !await track.canDecode()) throw new Error("Video frames cannot be decoded with WebCodecs.");
        if (done) return;
        const timestamp = await track.getFirstTimestamp();
        if (done) return;
        const sample = await new VideoSampleSink(track).getSample(timestamp);
        if (!sample) throw new Error("The video's first frame is unavailable.");
        let thumbnail: string;
        try {
          if (done) return;
          thumbnail = renderThumbnail(sample.displayWidth, sample.displayHeight,
            (ctx, width, height) => sample.draw(ctx, 0, 0, width, height));
        } finally {
          sample.close();
        }
        finish(null, thumbnail);
      } catch (error) {
        if (done) return;
        disposeInput();
        try { nativeThumbnail(error); } catch (nativeError) { finish(nativeError); }
      }
    }
    void decode();
  });
}

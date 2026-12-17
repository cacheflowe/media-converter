// Output-size estimates shared by the video, audio and batch workspaces.
// All numbers are rough: they exist so the user sees the effect of a setting
// before encoding, not to predict the exact file size.

import type { AudioFormatSpec } from "./audioFormats";
import { QUALITY_MBPS } from "./shared";

/** FLAC typically lands around 60% of the equivalent 16-bit PCM size. */
const FLAC_RATIO = 0.6;

export interface AudioEstimateOptions {
  duration: number;
  spec: AudioFormatSpec;
  /** Lossy target bitrate in bps (ignored for lossless formats). */
  bitrate: number;
  /** Used for lossless formats (WAV/FLAC). */
  sampleRate?: number;
  channels?: number;
}

export function estimateAudioBytes({ duration, spec, bitrate, sampleRate, channels }: AudioEstimateOptions): number {
  if (!(duration > 0)) return 0;
  if (spec.lossless) {
    const pcm = (sampleRate || 44100) * (channels || 2) * 2 * duration;
    return spec.ext === "wav" ? pcm : pcm * FLAC_RATIO;
  }
  return ((bitrate || 192_000) * duration) / 8;
}

export interface VideoBitrateOptions {
  /** Quality preset level (1–5), a 1080p30 reference scaled by pixels and fps. */
  quality: number;
  width: number;
  height: number;
  fps: number;
  /** Explicit bitrate in bps; when > 0 it overrides the quality preset. */
  customBitrate?: number;
}

export function estimateVideoBitrate({ quality, width, height, fps, customBitrate }: VideoBitrateOptions): number {
  if (customBitrate && customBitrate > 0) return customBitrate;
  const baseMbps = QUALITY_MBPS[quality] ?? 3.5;
  const pixelFactor = width && height ? (width * height) / (1920 * 1080) : 1;
  return baseMbps * 1_000_000 * pixelFactor * ((fps || 30) / 30);
}

/** (video + audio) bitrate × duration, in bytes. */
export function estimateStreamBytes(duration: number, ...bitrates: number[]): number {
  if (!(duration > 0)) return 0;
  return (bitrates.reduce((sum, bps) => sum + (bps || 0), 0) * duration) / 8;
}

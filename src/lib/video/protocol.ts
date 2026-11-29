/** Messages between the main thread and the video worker. */
import type { DecoderChoice } from './codecs';

export interface OpenedInfo {
  codec: string;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  ptsUs: number[];
  durationS: number;
  /** The decoder in use: 'prefer-software', 'prefer-hardware' or 'no-preference' (the browser's choice). */
  decoder: HardwareAcceleration;
}

export type ToWorker =
  | { type: 'open'; id: number; file: File; decoder?: DecoderChoice }
  | { type: 'decode'; id: number; from: number; to: number }
  | { type: 'close' };

export type FromWorker =
  | { type: 'opened'; id: number; info: OpenedInfo }
  | { type: 'open-failed'; id: number; kind: 'unsupported-codec' | 'unreadable' | 'frame-order'; codec?: string; message: string }
  | { type: 'frame'; id: number; index: number; bitmap: ImageBitmap }
  | { type: 'decoded'; id: number }
  | { type: 'decode-failed'; id: number; message: string };

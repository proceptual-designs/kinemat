/**
 * Frame table from a container's sample table (FR-MED-05, DM-02).
 *
 * Samples arrive in decode order. With B-frames, presentation order differs, so frames are
 * numbered by composition time (cts). Each frame records the decode-order position of its own
 * sample and of the sync sample (keyframe) that decoding must start from.
 */

export interface SampleInfo {
  /** Composition (presentation) time, in `timescale` units. */
  cts: number;
  /** Decode time, in `timescale` units. */
  dts: number;
  timescale: number;
  isSync: boolean;
  /** Byte offset and size of the sample in the file. */
  offset: number;
  size: number;
}

export interface FrameTable {
  /** Presentation timestamps in integer microseconds, from 0, one per frame in presentation order. */
  ptsUs: number[];
  /** Samples in decode order, with their presentation timestamp in microseconds. */
  decode: Array<SampleInfo & { ptsUs: number; frame: number }>;
  /** For each frame (presentation order), its sample's index in `decode`. */
  frameToDecode: number[];
  /** For each decode index, the decode index of the sync sample at or before it. */
  syncFor: number[];
}

export function buildFrameTable(samplesInDecodeOrder: readonly SampleInfo[]): FrameTable {
  const n = samplesInDecodeOrder.length;
  if (n === 0) throw new Error('The video has no frames.');
  if (!samplesInDecodeOrder[0]!.isSync) throw new Error('The video does not start with a keyframe.');

  const minCts = Math.min(...samplesInDecodeOrder.map((s) => s.cts / s.timescale));
  const order = samplesInDecodeOrder.map((s, d) => ({ d, t: s.cts / s.timescale })).sort((a, b) => a.t - b.t || a.d - b.d);

  const frameToDecode = new Array<number>(n);
  const frameOfDecode = new Array<number>(n);
  const ptsUs = new Array<number>(n);
  order.forEach(({ d, t }, frame) => {
    frameToDecode[frame] = d;
    frameOfDecode[d] = frame;
    ptsUs[frame] = Math.round((t - minCts) * 1e6);
  });
  for (let i = 1; i < n; i++) {
    if (ptsUs[i]! <= ptsUs[i - 1]!) ptsUs[i] = ptsUs[i - 1]! + 1; // keep times strictly increasing
  }

  const syncFor = new Array<number>(n);
  let lastSync = 0;
  for (let d = 0; d < n; d++) {
    if (samplesInDecodeOrder[d]!.isSync) lastSync = d;
    syncFor[d] = lastSync;
  }

  const decode = samplesInDecodeOrder.map((s, d) => ({ ...s, frame: frameOfDecode[d]!, ptsUs: ptsUs[frameOfDecode[d]!]! }));
  return { ptsUs, decode, frameToDecode, syncFor };
}

/**
 * Decode-order span [start, end] that must be fed to the decoder (then flushed) so that every
 * frame in [from, to] (presentation order, inclusive) is output. A frame's references always
 * have lower decode indices, so feeding from the earliest needed keyframe up to the highest
 * decode index in the window is enough.
 */
export function decodeSpan(table: FrameTable, from: number, to: number): { start: number; end: number } {
  const last = table.ptsUs.length - 1;
  const a = Math.max(0, Math.min(from, to));
  const b = Math.min(last, Math.max(from, to));
  let start = Infinity;
  let end = -1;
  for (let f = a; f <= b; f++) {
    const d = table.frameToDecode[f]!;
    start = Math.min(start, table.syncFor[d]!);
    end = Math.max(end, d);
  }
  return { start, end };
}

/** Nominal frame rate from the median frame interval, for display only (timing uses ptsUs). */
export function nominalFps(ptsUs: readonly number[]): number {
  if (ptsUs.length < 2) return 0;
  const gaps = ptsUs.slice(1).map((t, i) => t - ptsUs[i]!).sort((x, y) => x - y);
  const median = gaps[Math.floor(gaps.length / 2)]!;
  return median > 0 ? 1e6 / median : 0;
}

/** True when decode order differs from presentation order (the video has B-frames). */
export function hasReordering(table: Pick<FrameTable, 'decode'>): boolean {
  return table.decode.some((s, d) => s.frame !== d);
}

/**
 * AT-13: a decoder must hand frames back in presentation order, each with a timestamp from the
 * table. Some decoders (reported for Safari with B-frames) return them in decode order, which
 * would show the wrong picture for a frame number. Given the timestamps a test decode produced,
 * true only if they rise and every one is known. (Pictures restamped in rising order but still in
 * the wrong order cannot be seen from timestamps alone.)
 */
export function outputInPresentationOrder(timestamps: readonly number[], known: ReadonlySet<number> | ReadonlyMap<number, unknown>): boolean {
  let last = -Infinity;
  for (const ts of timestamps) {
    if (ts <= last || !known.has(ts)) return false;
    last = ts;
  }
  return timestamps.length > 0;
}


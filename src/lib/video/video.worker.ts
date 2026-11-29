/// <reference lib="webworker" />
/**
 * Video worker: demuxes MP4/MOV with mp4box.js and decodes with WebCodecs, off the main thread.
 * Each request decodes from the keyframe before a window of frames up to its last needed sample,
 * flushes, and sends back only the frames in the window as ImageBitmaps (transferred, not copied).
 * Every VideoFrame is closed as soon as it has been turned into a bitmap (hard rule 6).
 */
import { chooseDecoder, type DecoderChoice } from './codecs';
import { demuxMp4, DemuxError } from './demux';
import { buildFrameTable, decodeSpan, hasReordering, outputInPresentationOrder, type FrameTable } from './frameTable';
import type { FromWorker, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let file: File | null = null;
let table: FrameTable | null = null;
let config: VideoDecoderConfig | null = null;
/** The browser's default decoder, to fall back to once if the software one fails. */
let fallback: VideoDecoderConfig | null = null;
let frameOfPts = new Map<number, number>();
let queue: Promise<void> = Promise.resolve();

const post = (msg: FromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'open') queue = queue.then(() => open(msg.id, msg.file, msg.decoder));
  else if (msg.type === 'decode') queue = queue.then(() => decode(msg.id, msg.from, msg.to));
  else if (msg.type === 'close') self.close();
};

/**
 * Decode the first 30 frames (at least a group of pictures with its B-frames) and check the
 * decoder's output order (AT-13). This catches frames returned out of order or with timestamps
 * that are not in the table. It cannot see a decoder that returns pictures in the wrong order but
 * restamps them in rising order; that case needs the real-Safari check in docs/DEVICE-TESTING.md. 'error' means the check could not run (for example, a decoder
 * lost to another tab); the video then opens normally and any real decode problem shows later.
 */
/** Wait for the decoder's queue to drain a little, but never past an error or 5 s. */
function roomInQueue(dec: VideoDecoder, errored: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    if (errored() || dec.state === 'closed') return resolve();
    const done = () => {
      clearTimeout(timer);
      dec.removeEventListener('dequeue', done);
      resolve();
    };
    const timer = setTimeout(done, 5000);
    dec.addEventListener('dequeue', done, { once: true });
  });
}

async function orderCheck(f: File, t: FrameTable, cfg: VideoDecoderConfig, known: Map<number, number>): Promise<'ok' | 'order' | 'error'> {
  const out: number[] = [];
  let failed = false;
  const dec = new VideoDecoder({
    output: (frame) => {
      out.push(frame.timestamp);
      frame.close();
    },
    error: () => (failed = true),
  });
  try {
    dec.configure(cfg);
    const { end } = decodeSpan(t, 0, Math.min(t.ptsUs.length, 30) - 1);
    const span = t.decode.slice(0, end + 1);
    const lo = Math.min(...span.map((s) => s.offset));
    const hi = Math.max(...span.map((s) => s.offset + s.size));
    const block = hi - lo <= 32 * 1024 * 1024 ? new Uint8Array(await f.slice(lo, hi).arrayBuffer()) : null;
    for (let d = 0; d <= end && !failed; d++) {
      const s = t.decode[d]!;
      const data = block ? block.subarray(s.offset - lo, s.offset - lo + s.size) : new Uint8Array(await f.slice(s.offset, s.offset + s.size).arrayBuffer());
      dec.decode(new EncodedVideoChunk({ type: d === 0 || s.isSync ? 'key' : 'delta', timestamp: s.ptsUs, data }));
      if (dec.decodeQueueSize > 8) await roomInQueue(dec, () => failed);
    }
    if (!failed) await dec.flush();
  } catch {
    failed = true;
  } finally {
    if (dec.state !== 'closed') dec.close();
  }
  if (failed) return 'error';
  return outputInPresentationOrder(out, known) ? 'ok' : 'order';
}

async function open(id: number, f: File, choice: DecoderChoice = 'default'): Promise<void> {
  try {
    const v = await demuxMp4((start, end) => f.slice(start, end).arrayBuffer(), f.size);
    const base: VideoDecoderConfig = { codec: v.codec, codedWidth: v.codedWidth, codedHeight: v.codedHeight, description: v.description, optimizeForLatency: true };
    const cfg = await chooseDecoder(base, (c) => VideoDecoder.isConfigSupported(c), choice);
    if (!cfg) {
      post({ type: 'open-failed', id, kind: 'unsupported-codec', codec: v.codec, message: 'unsupported' });
      return;
    }
    const tab = buildFrameTable(v.samples);
    const known = new Map(tab.ptsUs.map((t, i) => [t, i]));
    // AT-13: with B-frames, check once that this browser's decoder returns frames in presentation
    // order with the right timestamps. If not, the opener uses the video element instead
    // (approximate timing, with its badge) rather than showing the wrong picture for a frame.
    // A decoder chosen for this video (Default's software, or one picked in Settings) that gets
    // the order wrong gives way to the browser's default before the video element is used.
    let use = cfg;
    if (hasReordering(tab) && (await orderCheck(f, tab, use, known)) === 'order') {
      if (use === base || (await orderCheck(f, tab, base, known)) === 'order') {
        post({ type: 'open-failed', id, kind: 'frame-order', codec: v.codec, message: 'decoder returned frames out of order' });
        return;
      }
      use = base;
    }
    file = f;
    config = use;
    // A chosen decoder that then fails falls back once to the browser's default (order-checked first).
    fallback = use.hardwareAcceleration ? base : null;
    table = tab;
    frameOfPts = known;
    post({
      type: 'opened',
      id,
      info: { codec: v.codec, width: v.codedWidth, height: v.codedHeight, rotation: v.rotation, ptsUs: table.ptsUs, durationS: v.durationS, decoder: use.hardwareAcceleration ?? 'no-preference' },
    });
  } catch (err) {
    const message = err instanceof DemuxError || err instanceof Error ? err.message : String(err);
    post({ type: 'open-failed', id, kind: 'unreadable', message });
  }
}

async function decode(id: number, from: number, to: number): Promise<void> {
  if (!file || !table || !config) {
    post({ type: 'decode-failed', id, message: 'No video is open.' });
    return;
  }
  const t = table;
  const { start, end } = decodeSpan(t, from, to);
  const lo = Math.max(0, Math.min(from, to));
  const hi = Math.min(t.ptsUs.length - 1, Math.max(from, to));
  const pending: Promise<void>[] = [];
  let failure = '';

  const decoder = new VideoDecoder({
    output: (frame) => {
      const index = frameOfPts.get(frame.timestamp);
      if (index === undefined || index < lo || index > hi) {
        frame.close();
        return;
      }
      pending.push(
        createImageBitmap(frame)
          .then((bitmap) => post({ type: 'frame', id, index, bitmap }, [bitmap]))
          .finally(() => frame.close()),
      );
    },
    error: (e) => (failure = e.message),
  });

  try {
    // Hand each frame over as soon as it is decoded, not when the decoder's buffer fills: the
    // first frames of a window reach the screen sooner, so playback does not wait for the batch.
    decoder.configure({ ...config, optimizeForLatency: true });
    // Read the span's bytes in one go when they sit close together, else sample by sample.
    const spanStart = Math.min(...t.decode.slice(start, end + 1).map((s) => s.offset));
    const spanEnd = Math.max(...t.decode.slice(start, end + 1).map((s) => s.offset + s.size));
    const oneRead = spanEnd - spanStart <= 32 * 1024 * 1024;
    const block = oneRead ? new Uint8Array(await file.slice(spanStart, spanEnd).arrayBuffer()) : null;

    for (let d = start; d <= end && !failure; d++) {
      const s = t.decode[d]!;
      const data = block
        ? block.subarray(s.offset - spanStart, s.offset - spanStart + s.size)
        : new Uint8Array(await file.slice(s.offset, s.offset + s.size).arrayBuffer());
      decoder.decode(new EncodedVideoChunk({ type: d === start || s.isSync ? 'key' : 'delta', timestamp: s.ptsUs, data }));
      if (decoder.decodeQueueSize > 8) await roomInQueue(decoder, () => !!failure);
    }
    if (!failure) await decoder.flush();
    await Promise.all(pending);
  } catch (err) {
    failure ||= err instanceof Error ? err.message : String(err);
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
  if (failure && fallback) {
    // The chosen decoder said yes but could not decode this video: use the browser's default from
    // now on, if it gets B-frames in order (AT-13).
    const next = fallback;
    fallback = null;
    if (!hasReordering(t) || (await orderCheck(file, t, next, frameOfPts)) !== 'order') {
      config = next;
      return decode(id, from, to);
    }
  }
  if (failure) post({ type: 'decode-failed', id, message: failure });
  else post({ type: 'decoded', id });
}

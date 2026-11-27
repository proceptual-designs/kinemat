/// <reference lib="webworker" />
/**
 * Video worker: demuxes MP4/MOV with mp4box.js and decodes with WebCodecs, off the main thread.
 * Each request decodes from the keyframe before a window of frames up to its last needed sample,
 * flushes, and sends back only the frames in the window as ImageBitmaps (transferred, not copied).
 * Every VideoFrame is closed as soon as it has been turned into a bitmap (hard rule 6).
 */
import { demuxMp4, DemuxError } from './demux';
import { buildFrameTable, decodeSpan, type FrameTable } from './frameTable';
import type { FromWorker, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let file: File | null = null;
let table: FrameTable | null = null;
let config: VideoDecoderConfig | null = null;
let frameOfPts = new Map<number, number>();
let queue: Promise<void> = Promise.resolve();

const post = (msg: FromWorker, transfer: Transferable[] = []) => self.postMessage(msg, transfer);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'open') queue = queue.then(() => open(msg.id, msg.file));
  else if (msg.type === 'decode') queue = queue.then(() => decode(msg.id, msg.from, msg.to));
  else if (msg.type === 'close') self.close();
};

async function open(id: number, f: File): Promise<void> {
  try {
    const v = await demuxMp4((start, end) => f.slice(start, end).arrayBuffer(), f.size);
    const cfg: VideoDecoderConfig = {
      codec: v.codec,
      codedWidth: v.codedWidth,
      codedHeight: v.codedHeight,
      description: v.description,
      optimizeForLatency: true,
    };
    const support = await VideoDecoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
    if (!support.supported) {
      post({ type: 'open-failed', id, kind: 'unsupported-codec', codec: v.codec, message: 'unsupported' });
      return;
    }
    file = f;
    config = cfg;
    table = buildFrameTable(v.samples);
    frameOfPts = new Map(table.ptsUs.map((t, i) => [t, i]));
    post({
      type: 'opened',
      id,
      info: { codec: v.codec, width: v.codedWidth, height: v.codedHeight, rotation: v.rotation, ptsUs: table.ptsUs, durationS: v.durationS },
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
    decoder.configure(config);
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
      if (decoder.decodeQueueSize > 8) await new Promise((r) => decoder.addEventListener('dequeue', r, { once: true }));
    }
    if (!failure) await decoder.flush();
    await Promise.all(pending);
  } catch (err) {
    failure ||= err instanceof Error ? err.message : String(err);
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
  if (failure) post({ type: 'decode-failed', id, message: failure });
  else post({ type: 'decoded', id });
}

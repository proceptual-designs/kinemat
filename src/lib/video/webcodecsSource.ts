/** FrameSource over WebCodecs in a worker, with a byte-capped frame cache on this side. */
import { codecName, type DecoderChoice } from './codecs';
import { FrameCache, cacheBytesFor, frameBytes, missRange, prefetchRange, trimRange, windowFrames } from './frameCache';
import type { FromWorker, OpenedInfo, ToWorker } from './protocol';
import { VideoOpenError, type FrameSource } from './types';

/**
 * Default cache cap for this device: 192 MB (about 23 frames at 1080p; NFR-PERF-03 allows 400 MB
 * in total), less on phones that report 2 GB of memory or less (`cacheBytesFor`).
 */
export const DEFAULT_CACHE_BYTES = cacheBytesFor((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory);

interface Waiter {
  resolve: (b: ImageBitmap) => void;
  reject: (e: Error) => void;
}

export class WebCodecsSource implements FrameSource {
  readonly width: number;
  readonly height: number;
  readonly rotation: 0 | 90 | 180 | 270;
  readonly ptsUs: readonly number[];
  readonly approximateTiming = false;
  readonly codecLabel: string;
  readonly decoder: string;

  private cache: FrameCache<ImageBitmap>;
  private waiters = new Map<number, Waiter[]>();
  private requests = new Map<number, { from: number; to: number }>();
  private nextId = 1;
  private window: number;
  private closed = false;
  /** Direction of travel, for prefetching (forwards until the student steps back). */
  private dir: 1 | -1 = 1;
  private last = -1;
  /** Frames asked for again after a decode finished without serving their waiters. */
  private retried = new Set<number>();

  private constructor(
    private worker: Worker,
    info: OpenedInfo,
    capBytes: number,
  ) {
    this.width = info.width;
    this.height = info.height;
    this.rotation = info.rotation;
    this.ptsUs = info.ptsUs;
    this.codecLabel = codecName(info.codec);
    this.decoder = info.decoder;
    this.cache = new FrameCache<ImageBitmap>(capBytes);
    this.window = windowFrames(capBytes, info.width, info.height);
    worker.onmessage = (e: MessageEvent<FromWorker>) => this.onMessage(e.data);
  }

  static open(file: File, capBytes = DEFAULT_CACHE_BYTES, decoder: DecoderChoice = 'default'): Promise<WebCodecsSource> {
    const worker = new Worker(new URL('./video.worker.ts', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      worker.onerror = (e) => {
        worker.terminate();
        reject(new VideoOpenError(e.message || 'The video worker failed to start.', 'no-decoder'));
      };
      worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data;
        if (m.type === 'opened') resolve(new WebCodecsSource(worker, m.info, capBytes));
        else if (m.type === 'open-failed') {
          worker.terminate();
          reject(new VideoOpenError(m.message, m.kind, m.codec ? codecName(m.codec) : undefined));
        }
      };
      const msg: ToWorker = { type: 'open', id: 0, file, decoder };
      worker.postMessage(msg);
    });
  }

  getFrame(index: number, stepping = false): Promise<ImageBitmap> {
    if (this.closed) return Promise.reject(new Error('The video is closed.'));
    const i = Math.max(0, Math.min(this.ptsUs.length - 1, Math.round(index)));
    if (stepping) {
      if (this.last >= 0 && i !== this.last) this.dir = i < this.last ? -1 : 1;
      this.last = i;
    }
    // Every request moves the focus (a thumbnail or export far away too), so what is kept is
    // always around the frames being used.
    this.cache.focus(i, this.dir);
    const hit = this.cache.get(i);
    if (hit) {
      this.cache.pin(i);
      this.prefetch(i);
      return Promise.resolve(hit);
    }
    const promise = new Promise<ImageBitmap>((resolve, reject) => {
      const list = this.waiters.get(i) ?? [];
      list.push({
        resolve: (b) => {
          this.cache.pin(i);
          resolve(b);
        },
        reject,
      });
      this.waiters.set(i, list);
    });
    if (!this.isRequested(i)) {
      // Mostly in the direction of travel, so the next steps are ready.
      const [a, b] = missRange(i, this.dir, this.window, this.ptsUs.length - 1);
      // Do not decode again what is already here or on its way (playback that outruns the decoder
      // used to re-request the frames just behind it).
      const [from, to] = trimRange(a, b, i, this.dir, (f) => this.cache.has(f) || this.isRequested(f));
      this.request(from, to);
    }
    return promise;
  }

  hasFrame(index: number): boolean {
    return this.cache.has(index);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const msg: ToWorker = { type: 'close' };
    this.worker.postMessage(msg);
    this.worker.terminate();
    this.cache.clear();
    for (const list of this.waiters.values()) list.forEach((w) => w.reject(new Error('The video is closed.')));
    this.waiters.clear();
  }

  private prefetch(i: number): void {
    const r = prefetchRange(i, this.dir, this.window, this.ptsUs.length - 1, (f) => this.cache.has(f) || this.isRequested(f));
    if (r) this.request(r[0], r[1]);
  }

  private isRequested(i: number): boolean {
    for (const r of this.requests.values()) if (i >= r.from && i <= r.to) return true;
    return false;
  }

  private request(from: number, to: number): void {
    const last = this.ptsUs.length - 1;
    const range = { from: Math.max(0, from), to: Math.min(last, to) };
    if (range.from > range.to) return;
    const id = this.nextId++;
    this.requests.set(id, range);
    const msg: ToWorker = { type: 'decode', id, ...range };
    this.worker.postMessage(msg);
  }

  private onMessage(m: FromWorker): void {
    if (this.closed) {
      if (m.type === 'frame') m.bitmap.close();
      return;
    }
    if (m.type === 'frame') {
      // A frame decoded again (overlapping windows) keeps the cached copy: someone may be drawing it.
      let bitmap = this.cache.get(m.index);
      if (bitmap) m.bitmap.close();
      else {
        bitmap = m.bitmap;
        this.cache.put(m.index, bitmap, frameBytes(this.width, this.height));
      }
      this.retried.delete(m.index);
      const list = this.waiters.get(m.index);
      if (list) {
        this.waiters.delete(m.index);
        list.forEach((w) => w.resolve(bitmap));
      }
    } else if (m.type === 'decoded' || m.type === 'decode-failed') {
      const range = this.requests.get(m.id);
      this.requests.delete(m.id);
      if (!range) return;
      for (let i = range.from; i <= range.to; i++) {
        const list = this.waiters.get(i);
        if (list && !this.isRequested(i)) {
          // A waiter that arrived after its frame went by (decoded, then dropped from the cache
          // before it was asked for: two callers, such as the video and the autotracker, moving
          // the cache's focus) is served by decoding that frame again, once.
          if (m.type === 'decoded' && !this.retried.has(i)) {
            this.retried.add(i);
            this.request(i, i);
            continue;
          }
          this.retried.delete(i);
          this.waiters.delete(i);
          const err = new Error(m.type === 'decode-failed' ? m.message : `Frame ${i} could not be decoded.`);
          list.forEach((w) => w.reject(err));
        }
      }
    }
  }
}

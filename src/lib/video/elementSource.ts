/**
 * Fallback FrameSource: an HTMLVideoElement, seeking to each frame's estimated time and using
 * requestVideoFrameCallback to wait until that frame is presented. Seeking is not guaranteed to
 * be frame-accurate (web.dev, requestVideoFrameCallback), so timing is marked approximate and
 * the app shows the "frame timing approximate" badge. Used for WebM, for codecs WebCodecs
 * cannot decode but the browser can play, and where WebCodecs is missing.
 */
import { FrameCache, frameBytes } from './frameCache';
import { VideoOpenError, type FrameSource } from './types';

type RvfcVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
};

const CACHE_BYTES = 64 * 1024 * 1024;
const FALLBACK_FPS = 30;

function once(target: EventTarget, ok: string, fail: string | null, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => {
      clearTimeout(timer);
      target.removeEventListener(ok, onOk);
      if (fail) target.removeEventListener(fail, onFail);
      fn();
    };
    const onOk = () => done(resolve);
    const onFail = () => done(() => reject(new Error(fail ?? 'error')));
    const timer = setTimeout(() => done(() => reject(new Error(`timed out waiting for ${ok}`))), ms);
    target.addEventListener(ok, onOk);
    if (fail) target.addEventListener(fail, onFail);
  });
}

/** Median gap between presented frames while playing briefly; the frame interval in seconds. */
async function measureInterval(video: RvfcVideo): Promise<number> {
  if (!video.requestVideoFrameCallback) return 1 / FALLBACK_FPS;
  const times: number[] = [];
  await new Promise<void>((resolve) => {
    const stop = setTimeout(resolve, 1500);
    const onFrame = (_now: number, meta: { mediaTime: number }) => {
      times.push(meta.mediaTime);
      if (times.length >= 15) {
        clearTimeout(stop);
        resolve();
      } else video.requestVideoFrameCallback!(onFrame);
    };
    video.requestVideoFrameCallback!(onFrame);
    video.play().catch(() => resolve());
  });
  video.pause();
  const gaps = times.slice(1).map((t, i) => t - times[i]!).filter((g) => g > 0.001).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  return median && median < 0.5 ? median : 1 / FALLBACK_FPS;
}

export class ElementSource implements FrameSource {
  readonly approximateTiming = true;
  readonly rotation = 0 as const; // the element already shows phone video upright
  readonly ptsUs: readonly number[];
  private cache: FrameCache<ImageBitmap>;
  private chain: Promise<unknown> = Promise.resolve();
  private closed = false;

  private constructor(
    private video: RvfcVideo,
    private url: string,
    readonly width: number,
    readonly height: number,
    private intervalS: number,
    durationS: number,
    readonly codecLabel: string,
  ) {
    const n = Math.max(1, Math.floor(durationS / intervalS + 1e-6));
    this.ptsUs = Array.from({ length: n }, (_, k) => Math.round(k * intervalS * 1e6));
    this.cache = new FrameCache<ImageBitmap>(CACHE_BYTES);
  }

  static async open(file: Blob, codecLabel = ''): Promise<ElementSource> {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video') as RvfcVideo;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    try {
      await once(video, 'loadeddata', 'error', 15_000);
      if (!video.videoWidth || !video.videoHeight) throw new Error('no picture');
      if (!Number.isFinite(video.duration)) {
        // Browser-recorded WebM often has no stored duration; seeking far ahead makes the browser work it out.
        video.currentTime = 1e7;
        await once(video, 'seeked', null, 10_000).catch(() => undefined);
        video.currentTime = 0;
        await once(video, 'seeked', null, 5_000).catch(() => undefined);
      }
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const interval = await measureInterval(video);
      video.currentTime = 0;
      return new ElementSource(video, url, video.videoWidth, video.videoHeight, interval, duration, codecLabel);
    } catch {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
      throw new VideoOpenError('This browser cannot play this video.', 'unsupported-codec', codecLabel || undefined);
    }
  }

  /** The element seeks on demand and has no cache to ask: playback paces itself as before. */
  hasFrame(): boolean {
    return true;
  }

  getFrame(index: number): Promise<ImageBitmap> {
    const i = Math.max(0, Math.min(this.ptsUs.length - 1, Math.round(index)));
    const run = async () => {
      if (this.closed) throw new Error('The video is closed.');
      const hit = this.cache.get(i);
      if (hit) {
        this.cache.pin(i);
        return hit;
      }
      // Aim for the middle of the frame's display interval, which makes the right frame most likely.
      const target = (this.ptsUs[i]! / 1e6) + this.intervalS / 2;
      const seeked = once(this.video, 'seeked', null, 5_000);
      this.video.currentTime = Math.min(target, Math.max(0, this.video.duration - 0.001));
      await seeked;
      if (this.video.requestVideoFrameCallback) {
        await Promise.race([
          new Promise((r) => this.video.requestVideoFrameCallback!(() => r(undefined))),
          new Promise((r) => setTimeout(r, 250)),
        ]);
      }
      const bitmap = await createImageBitmap(this.video);
      this.cache.put(i, bitmap, frameBytes(this.width, this.height));
      this.cache.pin(i);
      return bitmap;
    };
    const result = this.chain.then(run, run);
    this.chain = result.catch(() => undefined);
    return result;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.cache.clear();
    this.video.removeAttribute('src');
    this.video.load();
    URL.revokeObjectURL(this.url);
  }
}

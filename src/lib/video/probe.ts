/**
 * Read a video's size and length, and grab a small thumbnail, using an HTMLVideoElement.
 * This is a stopgap for build step 1; the WebCodecs video layer (step 2) replaces it with exact
 * frame times and a proper codec check.
 */
export class VideoUnplayableError extends Error {}

export interface VideoProbe {
  width: number;
  height: number;
  durationS: number;
  thumbnail: Blob | null;
}

const THUMB_W = 320;
const THUMB_H = 180;

export function probeVideo(file: Blob, timeoutMs = 15_000): Promise<VideoProbe> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new VideoUnplayableError('timeout'))), timeoutMs);

    let captured = false;
    const capture = () => {
      if (captured) return;
      captured = true;
      const info = { width: video.videoWidth, height: video.videoHeight, durationS: Number.isFinite(video.duration) ? video.duration : 0 };
      thumbnailFrom(video)
        .then((thumbnail) => finish(() => resolve({ ...info, thumbnail })))
        .catch(() => finish(() => resolve({ ...info, thumbnail: null })));
    };

    video.addEventListener('error', () => finish(() => reject(new VideoUnplayableError('decode'))));
    video.addEventListener('loadedmetadata', () => {
      if (!video.videoWidth || !video.videoHeight) {
        finish(() => reject(new VideoUnplayableError('no video track')));
        return;
      }
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      // Seek a little way in for a better thumbnail. Files with no stored duration (common for
      // browser-recorded WebM) are not seekable yet, so use the first decoded frame instead.
      if (d > 0) video.currentTime = Math.min(0.1, d / 2);
    });
    video.addEventListener('seeked', capture);
    video.addEventListener('loadeddata', () => {
      if (!(Number.isFinite(video.duration) && video.duration > 0)) capture();
    });
    video.src = url;
  });
}

function thumbnailFrom(video: HTMLVideoElement): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = '#0e1a22';
  ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  const scale = Math.min(THUMB_W / video.videoWidth, THUMB_H / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  ctx.drawImage(video, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.7));
}

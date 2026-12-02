import { expect, type Page } from '@playwright/test';
import { writeMp4 } from '../../src/lib/video/testing/mp4Writer';

export const COUNTER = { width: 320, height: 180, frames: 60, fps: 30, gop: 30, bits: 10, block: 32, rowY: 74 };

/** Record a short WebM in the page itself, so tests need no video fixture in the repo. */
export async function makeWebm(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d')!;
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    let frame = 0;
    const timer = setInterval(() => {
      ctx.fillStyle = `hsl(${(frame++ * 25) % 360} 80% 50%)`;
      ctx.fillRect(0, 0, 160, 90);
    }, 33);
    rec.start();
    await new Promise((r) => setTimeout(r, 700));
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.stop();
    await stopped;
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  });
  return Buffer.from(b64, 'base64');
}

/**
 * Encode an H.264 clip in the page with WebCodecs, each frame showing its own number as a row of
 * black or white blocks (a "burned-in frame counter", as in AT-02), then mux it in Node into a
 * plain MP4. Returns null if this browser cannot encode H.264.
 */
export async function makeCounterMp4(page: Page, over: Partial<typeof COUNTER> = {}): Promise<Buffer | null> {
  const opts = { ...COUNTER, ...over };
  const encoded = await page.evaluate(async (c) => {
    // Level 3.1 covers 720p; 1080p needs level 4.0.
    const big = c.width * c.height > 1280 * 720;
    const config: VideoEncoderConfig = { codec: big ? 'avc1.420028' : 'avc1.42001f', width: c.width, height: c.height, bitrate: big ? 8_000_000 : 2_000_000, framerate: c.fps, avc: { format: 'avc' } };
    if (typeof VideoEncoder === 'undefined' || !(await VideoEncoder.isConfigSupported(config)).supported) return null;
    const chunks: Array<{ data: string; timestamp: number; key: boolean }> = [];
    let description = '';
    const toB64 = (u8: Uint8Array) => {
      let s = '';
      for (const b of u8) s += String.fromCharCode(b);
      return btoa(s);
    };
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ data: toB64(data), timestamp: chunk.timestamp, key: chunk.type === 'key' });
        const desc = meta?.decoderConfig?.description;
        if (desc && !description) {
          description = toB64(desc instanceof ArrayBuffer ? new Uint8Array(desc) : new Uint8Array((desc as ArrayBufferView).buffer, (desc as ArrayBufferView).byteOffset, (desc as ArrayBufferView).byteLength));
        }
      },
      error: (e) => {
        throw e;
      },
    });
    encoder.configure(config);
    const canvas = new OffscreenCanvas(c.width, c.height);
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < c.frames; i++) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, c.width, c.height);
      for (let b = 0; b < c.bits; b++) {
        ctx.fillStyle = (i >> b) & 1 ? '#ffffff' : '#000000';
        ctx.fillRect(b * c.block, c.rowY, c.block, c.block);
      }
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / c.fps), duration: Math.round(1e6 / c.fps) });
      encoder.encode(frame, { keyFrame: i % c.gop === 0 });
      frame.close();
    }
    await encoder.flush();
    encoder.close();
    return { chunks, description };
  }, opts);
  if (!encoded) return null;

  const timescale = 30_000;
  const dur = timescale / opts.fps;
  const mp4 = writeMp4(
    encoded.chunks.map((ch, i) => ({ data: Buffer.from(ch.data, 'base64'), dts: i * dur, cts: i * dur, duration: dur, isSync: ch.key })),
    { width: opts.width, height: opts.height, timescale, avcC: Buffer.from(encoded.description, 'base64') },
  );
  return Buffer.from(mp4);
}

/** Read the frame number drawn in the viewer's canvas. */
export async function shownFrameNumber(page: Page): Promise<number> {
  return page.evaluate((c) => {
    const canvas = document.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const sx = canvas.width / c.width;
    const sy = canvas.height / c.height;
    let n = 0;
    for (let b = 0; b < c.bits; b++) {
      const px = ctx.getImageData(Math.floor((b * c.block + c.block / 2) * sx), Math.floor((c.rowY + c.block / 2) * sy), 1, 1).data;
      if (px[0]! > 128) n |= 1 << b;
    }
    return n;
  }, COUNTER);
}

/** Start a new project from a video, as a student does: Home, New project, Choose a video. */
export async function chooseVideo(page: Page, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  if (!/#\/new$/.test(page.url())) await page.goto('/#/new');
  const input = page.locator('input[type=file][accept^="video"]');
  // It is disabled until storage is ready (slower in some browsers); a student could not pick a file sooner.
  await expect(input).toBeEnabled();
  await input.setInputFiles(file);
  // The chosen video waits for Create project, so its name can be seen and changed first.
  await page.getByRole('button', { name: /^Create project/ }).click();
}

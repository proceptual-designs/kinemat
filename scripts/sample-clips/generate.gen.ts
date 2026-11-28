/**
 * Generates the animated sample clips (the shipped samples, FR-PRJ-06):
 *   npm run samples:make
 * For each scene in scenes.ts: draw every frame in Chromium, encode H.264 with WebCodecs, write a
 * plain MP4 (src/lib/video/testing/mp4Writer.ts) and a JSON file with the true positions.
 * Output: public/sample-clips/<name>.mp4 and <name>.json, dedicated to the public domain (CC0 1.0, see
 * public/sample-clips/LICENSE). This generator itself is MIT, like the rest of Kinemat.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { writeMp4 } from '../../src/lib/video/testing/mp4Writer';
import { BALL_R, BOB_R, FLOOR, H, PX_PER_M, SCENES, W, X0, toImage } from './scenes';

const OUT = 'public/sample-clips';

test.describe.configure({ mode: 'serial' });

for (const make of SCENES) {
  const scene = make();
  test(`sample clip: ${scene.name}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/'); // a secure origin, which WebCodecs needs
    const px = scene.frames.map((f) => toImage(f.x, f.y));
    const px2 = scene.frames2?.map((f) => toImage(f.x, f.y)) ?? null;
    const encoded = await page.evaluate(
      async (s) => {
        const config: VideoEncoderConfig = { codec: 'avc1.420028', width: s.W, height: s.H, bitrate: 4_000_000, bitrateMode: 'variable', latencyMode: 'quality', framerate: s.fps, avc: { format: 'avc' } };
        if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error('H.264 encoding is not available in this browser');
        const chunks: Array<{ data: string; key: boolean }> = [];
        let description = '';
        let failure: unknown = null;
        const b64 = (u8: Uint8Array) => {
          let out = '';
          for (let i = 0; i < u8.length; i += 0x8000) out += String.fromCharCode(...u8.subarray(i, i + 0x8000));
          return btoa(out);
        };
        const enc = new VideoEncoder({
          output: (chunk, meta) => {
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            chunks.push({ data: b64(data), key: chunk.type === 'key' });
            const d = meta?.decoderConfig?.description;
            if (d && !description) description = b64(d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array((d as ArrayBufferView).buffer, (d as ArrayBufferView).byteOffset, (d as ArrayBufferView).byteLength));
          },
          error: (e) => {
            failure = e; // thrown below, where it can reject this call
          },
        });
        enc.configure(config);
        const canvas = new OffscreenCanvas(s.W, s.H);
        const ctx = canvas.getContext('2d')!;
        const m = (v: number) => v * s.PX; // metres to pixels

        const background = () => {
          // Wall with faint panel joins, and a floor.
          ctx.fillStyle = '#e8e2d4';
          ctx.fillRect(0, 0, s.W, s.H);
          ctx.strokeStyle = '#d9d1bf';
          ctx.lineWidth = 2;
          for (let x = 160; x < s.W; x += 240) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, s.FLOOR);
            ctx.stroke();
          }
          ctx.fillStyle = '#b8a688';
          ctx.fillRect(0, s.FLOOR, s.W, s.H - s.FLOOR);
          ctx.fillStyle = '#8f7d60';
          ctx.fillRect(0, s.FLOOR, s.W, 3);
          ctx.fillStyle = '#6b6457';
          ctx.font = '600 16px system-ui, sans-serif';
          ctx.fillText(s.title, 16, 28);
          ctx.font = '13px system-ui, sans-serif';
          ctx.fillText('Kinemat sample · the ruler is 1 m long', 16, 48);
        };
        const ruler = () => {
          const [ax, ay] = s.stickA;
          const [bx, by] = s.stickB;
          const len = Math.hypot(bx - ax, by - ay);
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(Math.atan2(by - ay, bx - ax));
          for (let i = 0; i < 10; i++) {
            ctx.fillStyle = i % 2 ? '#1d1d1d' : '#f3d34a';
            ctx.fillRect((i * len) / 10, -5, len / 10, 10);
          }
          ctx.strokeStyle = '#1d1d1d';
          ctx.lineWidth = 1;
          ctx.strokeRect(0, -5, len, 10);
          ctx.restore();
          ctx.fillStyle = '#3d3a33';
          ctx.font = '600 13px system-ui, sans-serif';
          const vertical = Math.abs(bx - ax) < Math.abs(by - ay);
          ctx.fillText('1 m', vertical ? bx + 10 : (ax + bx) / 2 - 10, vertical ? (ay + by) / 2 : ay - 10);
        };
        const ball = (x: number, y: number, r: number) => {
          const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.2, x, y, r);
          g.addColorStop(0, '#ffb070');
          g.addColorStop(1, '#c8561a');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        };
        const shadow = (x: number, heightPx: number) => {
          const k = Math.max(0.25, 1 - heightPx / 400);
          ctx.fillStyle = `rgba(60, 45, 25, ${0.35 * k})`;
          ctx.beginPath();
          ctx.ellipse(x, s.FLOOR + 3, m(s.BALL_R) * 1.2 * k + 4, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        };

        for (let i = 0; i < s.px.length; i++) {
          background();
          ruler();
          const [x, y] = s.px[i]!;
          if (s.thing === 'ball') {
            shadow(x, s.FLOOR - y);
            ball(x, y, m(s.BALL_R));
          } else if (s.thing === 'cart') {
            const w = m(0.24);
            const h = m(0.08);
            ctx.fillStyle = '#2f6fb0';
            ctx.fillRect(x - w / 2, y - h / 2, w, h);
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(x, y, 6, 0, Math.PI * 2); // the dot to mark
            ctx.fill();
            ctx.fillStyle = '#222';
            for (const dx of [-w / 3, w / 3]) {
              ctx.beginPath();
              ctx.arc(x + dx, s.FLOOR - m(0.025), m(0.025), 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (s.thing === 'carts') {
            const pts = [s.px[i]!, s.px2![i]!];
            s.carts!.forEach((c, k) => {
              const [cx, cy] = pts[k]!;
              const w = m(c.w);
              const h = m(c.h);
              ctx.fillStyle = c.colour;
              ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
              ctx.fillStyle = '#222';
              for (const dx of [-w / 3, w / 3]) {
                ctx.beginPath();
                ctx.arc(cx + dx, s.FLOOR - m(0.025), m(0.025), 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(cx, cy, 6, 0, Math.PI * 2); // the dot to mark
              ctx.fill();
              ctx.fillStyle = '#3d3a33';
              ctx.font = '600 14px system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(c.label, cx, cy - h / 2 - 8);
              ctx.textAlign = 'left';
            });
          } else {
            const [px0, py0] = s.pivotPx!;
            ctx.fillStyle = '#5b5447';
            ctx.fillRect(px0 - 60, py0 - 8, 120, 8);
            ctx.strokeStyle = '#2b2b2b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px0, py0);
            ctx.lineTo(x, y);
            ctx.stroke();
            ball(x, y, m(s.BOB_R));
            // Dimension line beside the rest position: pivot to the ball's centre (centre of mass).
            const dx = px0 - 110;
            const yEnd = py0 + m(s.length!);
            ctx.strokeStyle = '#3d3a33';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(px0, py0);
            ctx.lineTo(dx - 8, py0);
            ctx.moveTo(px0, yEnd);
            ctx.lineTo(dx - 8, yEnd);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(dx, py0);
            ctx.lineTo(dx, yEnd);
            ctx.moveTo(dx - 5, py0 + 9);
            ctx.lineTo(dx, py0);
            ctx.lineTo(dx + 5, py0 + 9);
            ctx.moveTo(dx - 5, yEnd - 9);
            ctx.lineTo(dx, yEnd);
            ctx.lineTo(dx + 5, yEnd - 9);
            ctx.stroke();
            ctx.fillStyle = '#3d3a33';
            ctx.font = '600 15px system-ui, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(`L = ${s.length!.toFixed(2)} m`, dx - 10, (py0 + yEnd) / 2 + 5);
            ctx.font = '12px system-ui, sans-serif';
            ctx.fillText('pivot to centre of ball', dx - 10, (py0 + yEnd) / 2 + 22);
            ctx.textAlign = 'left';
          }
          const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / s.fps), duration: Math.round(1e6 / s.fps) });
          // A keyframe every quarter second: seeking and each decode window start close to one,
          // so playback on slow devices wastes little decoding (costs a little file size).
          enc.encode(frame, { keyFrame: i % Math.max(1, Math.round(s.fps / 4)) === 0 });
          frame.close();
          if (failure) throw failure;
          if (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 0));
        }
        await enc.flush();
        enc.close();
        if (failure) throw failure;
        if (!description) throw new Error('The encoder gave no H.264 decoder description (avcC); the MP4 would not play.');
        if (chunks.length !== s.px.length) throw new Error(`The encoder returned ${chunks.length} frames for ${s.px.length}.`);
        return { chunks, description };
      },
      {
        W,
        H,
        FLOOR,
        PX: PX_PER_M,
        BALL_R,
        BOB_R,
        length: scene.length ?? null,
        fps: scene.fps,
        title: scene.title,
        thing: scene.thing,
        px,
        px2,
        carts: scene.carts ?? null,
        stickA: toImage(...scene.stick.a),
        stickB: toImage(...scene.stick.b),
        pivotPx: scene.pivot ? toImage(...scene.pivot) : null,
      },
    );

    const timescale = scene.fps * 1000;
    const dur = 1000;
    const mp4 = writeMp4(
      encoded.chunks.map((c, i) => ({ data: Buffer.from(c.data, 'base64'), dts: i * dur, cts: i * dur, duration: dur, isSync: c.key })),
      { width: W, height: H, timescale, avcC: Buffer.from(encoded.description, 'base64'), moovFirst: true },
    );
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/${scene.name}.mp4`, mp4);
    writeFileSync(
      `${OUT}/${scene.name}.json`,
      JSON.stringify(
        {
          name: scene.name,
          title: scene.title,
          licence: 'CC0 1.0 (public domain dedication; see public/sample-clips/LICENSE)',
          width: W,
          height: H,
          fps: scene.fps,
          frames: scene.frames.length,
          pxPerMetre: PX_PER_M,
          origin: { note: 'world x = 0 at image x, floor (world y = 0) at image y', imageX: X0, imageY: FLOOR },
          stick: { a: toImage(...scene.stick.a), b: toImage(...scene.stick.b), lengthM: 1 },
          truth: scene.truth,
          // The object's centre in image pixels, one per frame (for tests and checking marks).
          positions: px.map(([x, y]) => [Number(x.toFixed(3)), Number(y.toFixed(3))]),
          ...(px2 ? { positions2: px2.map(([x, y]) => [Number(x.toFixed(3)), Number(y.toFixed(3))]) } : {}),
        },
        null,
        1,
      ),
    );
  });
}

/**
 * Images for export: the graph as PNG (from its SVG, FR-EXP-03) and the current frame with the
 * axes, stick, trails and marks drawn on (FR-EXP-04). Both are drawn at full size, off screen.
 */
import { pointAt, pixelsPerMetre } from '../analysis/calibration';
import { t } from '../i18n';
import type { Project } from '../project/schema';
import { getMark, imageSeries, trackStyle } from '../project/tracks';
import { markerPath } from '../ui/markers';
import { drawUpright } from '../video/draw';
import type { FrameSource } from '../video/types';

function canvasBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error(t('export.imageFailed')))), 'image/png'));
}

/** Rasterise an SVG document to PNG at `scale` times its size. */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    return await canvasBlob(c);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The frame at `index`, upright and full size, with the project's overlays drawn on. */
export async function frameImage(source: FrameSource, index: number, project: Project, ptsUs: readonly number[]): Promise<Blob> {
  const c = document.createElement('canvas');
  const bitmap = await source.getFrame(index);
  drawUpright(c, bitmap, source);
  const ctx = c.getContext('2d')!;
  const k = Math.max(c.width, c.height) / 640; // line widths in "640 px wide" units
  const dark = (draw: () => void, width: number, colour: string) => {
    ctx.lineWidth = width * k + 2.5 * k;
    ctx.strokeStyle = 'rgba(14,26,34,0.85)';
    draw();
    ctx.stroke();
    ctx.lineWidth = width * k;
    ctx.strokeStyle = colour;
    draw();
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Axes: lines through the origin, +x and +y labelled.
  const { origin, angleDeg } = project.axes;
  const far = Math.hypot(c.width, c.height) * 2;
  for (const a of [angleDeg, angleDeg + 90]) {
    const p = pointAt(origin, a, far);
    const q = pointAt(origin, a + 180, far);
    dark(() => {
      ctx.beginPath();
      ctx.moveTo(q[0], q[1]);
      ctx.lineTo(p[0], p[1]);
    }, 1.5, '#cc79a7');
  }
  ctx.font = `700 ${Math.round(13 * k)}px system-ui, sans-serif`;
  ctx.fillStyle = '#f2c6dd';
  const px = pointAt(origin, angleDeg, 60 * k);
  const py = pointAt(origin, angleDeg + 90, 60 * k);
  ctx.fillText('+x', px[0] + 4 * k, px[1] + 16 * k);
  ctx.fillText('+y', py[0] + 6 * k, py[1]);

  // Calibration stick, with its length.
  const cal = project.calibration;
  if (cal && pixelsPerMetre(cal) !== null) {
    dark(() => {
      ctx.beginPath();
      ctx.moveTo(cal.a[0], cal.a[1]);
      ctx.lineTo(cal.b[0], cal.b[1]);
    }, 2.5, '#56b4e9');
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${cal.length.value} ${cal.length.unit}`, (cal.a[0] + cal.b[0]) / 2 + 6 * k, (cal.a[1] + cal.b[1]) / 2 - 8 * k);
  }

  // Tracks: trails with marker shapes, the current mark larger.
  for (const tr of project.tracks) {
    const st = trackStyle(tr);
    const s = imageSeries(tr, project.clip, ptsUs);
    if (tr.overlays.trail) {
      let open = false;
      dark(() => {
        ctx.beginPath();
        open = false;
        s.frames.forEach((_, i) => {
          if (Number.isNaN(s.x[i]!)) {
            open = false;
            return;
          }
          if (open) ctx.lineTo(s.x[i]!, s.y[i]!);
          else ctx.moveTo(s.x[i]!, s.y[i]!);
          open = true;
        });
      }, 1.5, st.colour);
      s.frames.forEach((_, i) => {
        if (Number.isNaN(s.x[i]!)) return;
        const path = new Path2D(markerPath(st.shape, 4 * k));
        ctx.save();
        ctx.translate(s.x[i]!, s.y[i]!);
        ctx.lineWidth = 2 * k;
        ctx.strokeStyle = st.colour;
        ctx.stroke(path);
        ctx.restore();
      });
    }
    const m = getMark(tr, index);
    if (m) {
      const path = new Path2D(markerPath(st.shape, 8 * k));
      ctx.save();
      ctx.translate(m[0], m[1]);
      ctx.lineWidth = 5 * k;
      ctx.strokeStyle = 'rgba(14,26,34,0.85)';
      ctx.stroke(path);
      ctx.lineWidth = 2.5 * k;
      ctx.strokeStyle = st.colour;
      ctx.stroke(path);
      ctx.restore();
    }
  }
  return canvasBlob(c);
}

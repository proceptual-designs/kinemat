// Run every candidate tracker over every clip in clips.json; write results/<id>.json.
// Usage: node run.mjs [filter]
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { toGray, snap, makeNCC, makeColour, makeMotion, makeHybrid, makeV2 } from './trackers.mjs';
const ONLY = process.env.ONLY; // e.g. v2: run only that tracker, into results_<ONLY>/

const here = new URL('.', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const clips = JSON.parse(readFileSync(here + 'clips.json', 'utf8'));
const filter = process.argv[2];
const OUTDIR = ONLY ? `results_${ONLY}` : 'results';
mkdirSync(here + OUTDIR, { recursive: true });

function probe(file) {
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number);
  return { w, h };
}

async function* frames(file, w, h) {
  const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const size = w * h * 3;
  let frame = Buffer.allocUnsafe(size), off = 0;
  for await (const chunk of p.stdout) {
    let c = 0;
    while (c < chunk.length) {
      const n = Math.min(size - off, chunk.length - c);
      chunk.copy(frame, off, c, c + n); off += n; c += n;
      if (off === size) { yield frame; frame = Buffer.allocUnsafe(size); off = 0; }
    }
  }
}

/** Median grey background from up to 31 frames spread over the clip. */
async function background(file, w, h, count) {
  const step = Math.max(1, Math.floor(count / 31)), samples = [];
  let i = 0;
  for await (const rgb of frames(file, w, h)) { if (i % step === 0 && samples.length < 31) samples.push(toGray(rgb, w, h)); i++; }
  const bg = new Float32Array(w * h), col = new Float32Array(samples.length);
  for (let k = 0; k < bg.length; k++) {
    for (let s = 0; s < samples.length; s++) col[s] = samples[s][k];
    col.sort(); bg[k] = col[col.length >> 1];
  }
  return { bg, frames: i };
}

/** Constant-acceleration prediction from the last valid marks (quadratic in frame number). */
function predict(pts, i) {
  const v = [];
  for (let j = i - 1; j >= 0 && v.length < 4 && i - j <= 10; j--) if (pts[j]) v.push([j, pts[j][0], pts[j][1]]);
  if (!v.length) return null;
  if (v.length === 1) return { x: v[0][1], y: v[0][2], speed: 0 };
  const fit = (col) => {
    if (v.length === 2) { const [a, b] = v; const s = (a[col] - b[col]) / (a[0] - b[0]); return [a[col] + s * (i - a[0]), s]; }
    // least squares quadratic through the points, in t = j - i
    let S = [0, 0, 0, 0, 0], B = [0, 0, 0];
    for (const p of v) { const t = p[0] - i; let tk = 1; for (let k = 0; k < 5; k++) { S[k] += tk; if (k < 3) B[k] += tk * p[col]; tk *= t; } }
    const M = [[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M);
    const rep = (c) => M.map((row, r) => row.map((x, k) => (k === c ? B[r] : x)));
    return [det(rep(0)) / D, det(rep(1)) / D];
  };
  const [x, vx] = fit(1), [y, vy] = fit(2);
  return { x, y, speed: Math.hypot(vx, vy) };
}

for (const clip of clips) {
  if (filter && !clip.id.includes(filter)) continue;
  const { w, h } = probe(clip.file);
  const t0 = performance.now();
  const { bg, frames: count } = await background(clip.file, w, h, clip.frames ?? 2000);
  const bgMs = performance.now() - t0;
  for (const track of clip.tracks) {
    const all = { ncc: () => makeNCC(), 'ncc-update': () => makeNCC({ update: 0.15 }), colour: () => makeColour(), motion: () => makeMotion(bg), hybrid: () => makeHybrid(bg),
      v2: () => makeV2(), 'v2-gray': () => makeV2({ colour: false }) };
    const makers = ONLY ? ONLY.split(',').map((k) => all[k]) : ['ncc', 'ncc-update', 'colour', 'motion', 'hybrid'].map((k) => all[k]);
    const runs = makers.map((mk) => ({ t: mk(), pts: [], scores: [], lost: 0, ms: 0, steps: 0, ended: false, redetect: 0 }));
    let i = 0, start = null, r = track.r;
    for await (const rgb of frames(clip.file, w, h)) {
      if (i < track.from || (track.to != null && i > track.to)) { i++; continue; }
      const f = { w, h, rgb, gray: toGray(rgb, w, h) };
      if (i === track.from) {
        start = track.exact ? { x: track.x, y: track.y, r } : snap(f, track.x, track.y, r);
        if (!track.exact) r = Math.min(r * 1.5, Math.max(r * 0.6, start.r));
        for (const run of runs) { run.t.init(f, start.x, start.y, r); run.pts[i] = [start.x, start.y]; run.scores[i] = 1; }
        i++; continue;
      }
      for (const run of runs) {
        if (run.ended) continue;
        const p = predict(run.pts, i);
        if (!p || p.x < -r || p.y < -r || p.x > w + r || p.y > h + r) { run.ended = true; continue; }
        const rad = Math.min(300, (1.5 * r + 0.6 * p.speed + 6) * (1 + 0.5 * run.lost));
        const a = performance.now();
        const m = run.t.step(f, p.x, p.y, rad);
        run.ms += performance.now() - a; run.steps++;
        if (m && m.ok) { run.pts[i] = [m.x, m.y]; run.scores[i] = m.score; run.lost = 0; if (m.redetected) run.redetect++; }
        else { run.pts[i] = null; run.scores[i] = m ? m.score : null; run.lost++; if (run.lost > 15) run.ended = true; }
      }
      i++;
    }
    const out = {
      clip: clip.id, track: track.name, w, h, from: track.from, start, r, frames: count, bgMs: Math.round(bgMs),
      runs: Object.fromEntries(runs.map((run) => [run.t.name, {
        pts: Array.from({ length: count }, (_, k) => run.pts[k] ?? null),
        scores: Array.from({ length: count }, (_, k) => run.scores[k] ?? null),
        msPerFrame: +(run.ms / Math.max(1, run.steps)).toFixed(2), redetect: run.redetect,
        separation: run.t.separation,
      }])),
    };
    writeFileSync(`${here}${OUTDIR}/${clip.id}__${track.name}.json`, JSON.stringify(out));
    console.log(clip.id, track.name, Object.entries(out.runs).map(([k, v]) => `${k}:${v.pts.filter(Boolean).length}pts ${v.msPerFrame}ms`).join('  '));
  }
}

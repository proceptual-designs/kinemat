// Candidate autotrackers for Kinemat (investigation only; clean-room, written from published ideas:
// normalised cross-correlation, colour segmentation, background subtraction, constant-acceleration prediction).
// Every tracker sees frames as { w, h, rgb: Uint8Array, gray: Float32Array } and is asked to find the object
// near a predicted position within a search radius.

/** Grey level (Rec. 601 luma). */
export function toGray(rgb, w, h) {
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 3) g[i] = 0.299 * rgb[j] + 0.587 * rgb[j + 1] + 0.114 * rgb[j + 2];
  return g;
}

/** Box-downsample a grey image by an integer factor s. */
export function down(g, w, h, s) {
  if (s === 1) return { g, w, h };
  const W = Math.floor(w / s), H = Math.floor(h / s), o = new Float32Array(W * H), n = s * s;
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    let t = 0;
    for (let y = Y * s; y < Y * s + s; y++) for (let x = X * s, k = y * w + x; x < X * s + s; x++, k++) t += g[k];
    o[Y * W + X] = t / n;
  }
  return { g: o, w: W, h: H };
}

/**
 * Snap a tap to the object under it: the centroid of the pixels near (x, y) that differ from the ring of
 * background around them. Returns the centre and an equivalent radius.
 */
export function snap(f, x, y, r) {
  const { w, h, rgb } = f;
  const R0 = 2 * r, R1 = 2.6 * r;
  let bg = [0, 0, 0], nb = 0;
  for (let yy = Math.floor(y - R1); yy <= y + R1; yy++) for (let xx = Math.floor(x - R1); xx <= x + R1; xx++) {
    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
    const d = Math.hypot(xx - x, yy - y);
    if (d < R0 || d > R1) continue;
    const k = 3 * (yy * w + xx); bg[0] += rgb[k]; bg[1] += rgb[k + 1]; bg[2] += rgb[k + 2]; nb++;
  }
  bg = bg.map((v) => v / Math.max(1, nb));
  const ds = [];
  const R = 1.4 * r;
  for (let yy = Math.floor(y - R); yy <= y + R; yy++) for (let xx = Math.floor(x - R); xx <= x + R; xx++) {
    if (xx < 0 || yy < 0 || xx >= w || yy >= h || Math.hypot(xx - x, yy - y) > R) continue;
    const k = 3 * (yy * w + xx);
    ds.push([xx, yy, Math.hypot(rgb[k] - bg[0], rgb[k + 1] - bg[1], rgb[k + 2] - bg[2])]);
  }
  const sorted = ds.map((d) => d[2]).sort((a, b) => a - b);
  const thr = Math.max(20, sorted[Math.floor(sorted.length * 0.5)]);
  let sx = 0, sy = 0, n = 0;
  for (const [xx, yy, d] of ds) if (d > thr) { sx += xx; sy += yy; n++; }
  if (n < 4) return { x, y, r };
  return { x: sx / n, y: sy / n, r: Math.max(3, Math.sqrt(n / Math.PI)) };
}

// ---------------------------------------------------------------- template matching (ZNCC)

function patch(g, w, h, cx, cy, half) {
  const side = 2 * half + 1, t = new Float32Array(side * side);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = Math.min(w - 1, Math.max(0, cx - half + i)), y = Math.min(h - 1, Math.max(0, cy - half + j));
    t[j * side + i] = g[y * w + x];
  }
  return t;
}

function zeroMean(t) {
  let m = 0; for (const v of t) m += v; m /= t.length;
  const z = new Float32Array(t.length); let ss = 0;
  for (let i = 0; i < t.length; i++) { z[i] = t[i] - m; ss += z[i] * z[i]; }
  return { z, norm: Math.sqrt(ss) };
}

/** ZNCC of a zero-mean template over integer centres in [x0..x1]x[y0..y1]. Returns the score map. */
function zncc(g, w, h, tz, tnorm, half, x0, y0, x1, y1) {
  const side = 2 * half + 1, n = side * side, W = x1 - x0 + 1, H = y1 - y0 + 1;
  const out = new Float32Array(W * H).fill(-1);
  for (let cy = y0; cy <= y1; cy++) {
    if (cy - half < 0 || cy + half >= h) continue;
    for (let cx = x0; cx <= x1; cx++) {
      if (cx - half < 0 || cx + half >= w) continue;
      let s = 0, s1 = 0, s2 = 0;
      for (let j = 0; j < side; j++) {
        let k = (cy - half + j) * w + (cx - half), q = j * side;
        for (let i = 0; i < side; i++, k++, q++) { const v = g[k]; s += tz[q] * v; s1 += v; s2 += v * v; }
      }
      const varI = s2 - (s1 * s1) / n;
      out[(cy - y0) * W + (cx - x0)] = varI > 1e-6 && tnorm > 1e-6 ? s / (tnorm * Math.sqrt(varI)) : 0;
    }
  }
  return { out, W, H };
}

function peak({ out, W, H }, x0, y0) {
  let best = -2, bi = 0;
  for (let i = 0; i < out.length; i++) if (out[i] > best) { best = out[i]; bi = i; }
  const px = bi % W, py = Math.floor(bi / W);
  // Sub-pixel: a parabola through the peak and its neighbours, in x and in y.
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? best : out[y * W + x]);
  const sub = (a, b, c) => { const d = a - 2 * b + c; return d < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0; };
  return { x: x0 + px + sub(at(px - 1, py), best, at(px + 1, py)), y: y0 + py + sub(at(px, py - 1), best, at(px, py + 1)), score: best };
}

/**
 * Template matching with zero-mean normalised cross-correlation, coarse to fine: at a scale where the template
 * is at most about 21 px across, then refined at full resolution. `update` blends the template towards each
 * confident match, which follows slow changes of look (rotation, blur, lighting) at the risk of drift.
 */
export function makeNCC({ update = 0 } = {}) {
  let half, s, T, Tc, halfC;
  const build = (f, x, y) => {
    T = zeroMean(patch(f.gray, f.w, f.h, Math.round(x), Math.round(y), half));
    const d = down(f.gray, f.w, f.h, s);
    Tc = zeroMean(patch(d.g, d.w, d.h, Math.round(x / s), Math.round(y / s), halfC));
  };
  let raw, rawC;
  return {
    name: update ? 'ncc-update' : 'ncc',
    init(f, x, y, r) {
      half = Math.max(5, Math.round(1.4 * r));
      s = Math.max(1, Math.ceil((2 * half + 1) / 21));
      halfC = Math.max(3, Math.round(half / s));
      build(f, x, y);
      raw = patch(f.gray, f.w, f.h, Math.round(x), Math.round(y), half);
      const d = down(f.gray, f.w, f.h, s);
      rawC = patch(d.g, d.w, d.h, Math.round(x / s), Math.round(y / s), halfC);
    },
    step(f, px, py, rad) {
      let cx = px, cy = py;
      if (s > 1) {
        const d = f.down ??= {};
        const D = d[s] ??= down(f.gray, f.w, f.h, s);
        const R = Math.ceil(rad / s) + 1, X = Math.round(px / s), Y = Math.round(py / s);
        const m = peak(zncc(D.g, D.w, D.h, Tc.z, Tc.norm, halfC, X - R, Y - R, X + R, Y + R), X - R, Y - R);
        cx = m.x * s + (s - 1) / 2; cy = m.y * s + (s - 1) / 2;
      }
      const R = s > 1 ? s + 1 : Math.ceil(rad), X = Math.round(cx), Y = Math.round(cy);
      const m = peak(zncc(f.gray, f.w, f.h, T.z, T.norm, half, X - R, Y - R, X + R, Y + R), X - R, Y - R);
      if (update && m.score > 0.8) {
        const now = patch(f.gray, f.w, f.h, Math.round(m.x), Math.round(m.y), half);
        for (let i = 0; i < raw.length; i++) raw[i] = (1 - update) * raw[i] + update * now[i];
        T = zeroMean(raw);
        if (s > 1) {
          const D = f.down[s];
          const nowC = patch(D.g, D.w, D.h, Math.round(m.x / s), Math.round(m.y / s), halfC);
          for (let i = 0; i < rawC.length; i++) rawC[i] = (1 - update) * rawC[i] + update * nowC[i];
          Tc = zeroMean(rawC);
        }
      }
      return { x: m.x, y: m.y, ok: m.score >= 0.5, score: m.score };
    },
  };
}

// ---------------------------------------------------------------- blobs (colour and motion)

/** 4-connected components of a mask over a window; returns [{n, sx, sy}]. */
function components(mask, W, H) {
  const lab = new Int32Array(W * H), out = [], stack = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || lab[i]) continue;
    const id = out.length + 1; let n = 0, sx = 0, sy = 0;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const k = stack.pop(), x = k % W, y = (k - x) / W;
      n++; sx += x; sy += y;
      for (const q of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1])
        if (q >= 0 && mask[q] && !lab[q]) { lab[q] = id; stack.push(q); }
    }
    out.push({ n, x: sx / n, y: sy / n });
  }
  return out;
}

function pick(comps, x0, y0, px, py, minArea, maxArea) {
  let best = null, bd = Infinity;
  for (const c of comps) {
    if (c.n < minArea || c.n > maxArea) continue;
    const d = Math.hypot(c.x + x0 - px, c.y + y0 - py);
    if (d < bd) { bd = d; best = c; }
  }
  return best && { x: best.x + x0, y: best.y + y0, area: best.n };
}

/** Colour segmentation: pixels close to the object's colour (chosen to separate it from its surroundings). */
export function makeColour() {
  let c, thr, area, sep;
  const dist = (rgb, k) => Math.hypot(rgb[k] - c[0], rgb[k + 1] - c[1], rgb[k + 2] - c[2]);
  return {
    name: 'colour',
    init(f, x, y, r) {
      const { w, h, rgb } = f, inner = [], ring = [];
      let s = [0, 0, 0], n = 0;
      for (let yy = Math.floor(y - r); yy <= y + r; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || Math.hypot(xx - x, yy - y) > 0.6 * r) continue;
        const k = 3 * (yy * w + xx); s[0] += rgb[k]; s[1] += rgb[k + 1]; s[2] += rgb[k + 2]; n++;
      }
      c = s.map((v) => v / n);
      for (let yy = Math.floor(y - 3 * r); yy <= y + 3 * r; yy++) for (let xx = Math.floor(x - 3 * r); xx <= x + 3 * r; xx++) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const d = Math.hypot(xx - x, yy - y), k = 3 * (yy * w + xx);
        if (d <= 0.7 * r) inner.push(dist(rgb, k)); else if (d >= 1.8 * r && d <= 3 * r) ring.push(dist(rgb, k));
      }
      inner.sort((a, b) => a - b); ring.sort((a, b) => a - b);
      const dIn = inner[Math.floor(inner.length * 0.9)], dOut = ring[Math.floor(ring.length * 0.05)];
      sep = dOut / Math.max(1, dIn);
      thr = dOut > dIn ? (dIn + dOut) / 2 : dIn * 1.2;
      area = Math.PI * r * r;
    },
    step(f, px, py, rad) {
      const { w, h, rgb } = f, R = Math.ceil(rad);
      const x0 = Math.max(0, Math.round(px) - R), y0 = Math.max(0, Math.round(py) - R);
      const x1 = Math.min(w - 1, Math.round(px) + R), y1 = Math.min(h - 1, Math.round(py) + R);
      if (x1 <= x0 || y1 <= y0) return null;
      const W = x1 - x0 + 1, H = y1 - y0 + 1, mask = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mask[y * W + x] = dist(rgb, 3 * ((y + y0) * w + x + x0)) < thr ? 1 : 0;
      const b = pick(components(mask, W, H), x0, y0, px, py, 0.15 * area, 4 * area);
      return b && { x: b.x, y: b.y, ok: true, score: sep };
    },
    get separation() { return sep; },
  };
}

/**
 * Background subtraction: the median of frames sampled across the clip is the empty scene; pixels that differ
 * from it are moving things. Needs a still camera.
 */
export function makeMotion(background) {
  let area, thr;
  return {
    name: 'motion',
    init(f, x, y, r) {
      area = Math.PI * r * r;
      // Noise level: median absolute difference from the background over the frame.
      const d = []; for (let i = 0; i < f.gray.length; i += 97) d.push(Math.abs(f.gray[i] - background[i]));
      d.sort((a, b) => a - b);
      thr = Math.max(18, 4 * d[Math.floor(d.length / 2)]);
    },
    step(f, px, py, rad) {
      const { w, h, gray } = f, R = Math.ceil(rad);
      const x0 = Math.max(0, Math.round(px) - R), y0 = Math.max(0, Math.round(py) - R);
      const x1 = Math.min(w - 1, Math.round(px) + R), y1 = Math.min(h - 1, Math.round(py) + R);
      if (x1 <= x0 || y1 <= y0) return null;
      const W = x1 - x0 + 1, H = y1 - y0 + 1, mask = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const k = (y + y0) * w + x + x0; mask[y * W + x] = Math.abs(gray[k] - background[k]) > thr ? 1 : 0;
      }
      const b = pick(components(mask, W, H), x0, y0, px, py, 0.15 * area, 4 * area);
      return b && { x: b.x, y: b.y, ok: true, score: 1 };
    },
  };
}

/**
 * Hybrid: template matching with update; when the match is weak, look for a moving blob near the prediction
 * and, if one is found, restart the template there.
 */
export function makeHybrid(background) {
  const ncc = makeNCC({ update: 0.15 }), mot = makeMotion(background);
  let r0;
  return {
    name: 'hybrid',
    init(f, x, y, r) { r0 = r; ncc.init(f, x, y, r); mot.init(f, x, y, r); },
    step(f, px, py, rad) {
      const m = ncc.step(f, px, py, rad);
      if (m.score >= 0.7) return m;
      const b = mot.step(f, px, py, rad);
      if (b) { ncc.init(f, b.x, b.y, r0); return { ...b, score: m.score, redetected: true }; }
      return m;
    },
  };
}

// ---------------------------------------------------------------- v2: the candidate for Kinemat

/** Per-channel planes (R, G, B as Float32) for colour-aware matching. */
export function planes(f) {
  if (f.planes) return f.planes;
  const n = f.w * f.h, p = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0, j = 0; i < n; i++, j += 3) { p[0][i] = f.rgb[j]; p[1][i] = f.rgb[j + 1]; p[2][i] = f.rgb[j + 2]; }
  return (f.planes = p);
}

/**
 * v2: fixed colour ZNCC template (no drift), coarse to fine; a minimum search radius of 3 r (objects that start
 * at rest leap); when the best match is weak, a wide coarse search (re-acquire) before giving up; a gap rather than
 * a guess when nothing matches well (score < 0.6).
 */
export function makeV2({ context = 1.25, colour = true } = {}) {
  let half, s, halfC, T = [], Tc = [], r0, col, colourOK;
  const scaled = (f) => {
    const key = 'v2down' + s;
    if (f[key]) return f[key];
    const P = colour ? planes(f) : [f.gray];
    return (f[key] = P.map((g) => down(g, f.w, f.h, s)));
  };
  const score = (P, tz, h, x0, y0, x1, y1) => {
    // mean of per-channel ZNCC maps
    let acc = null, W, Hh;
    for (let c = 0; c < P.length; c++) {
      const m = zncc(P[c].g, P[c].w, P[c].h, tz[c].z, tz[c].norm, h, x0, y0, x1, y1);
      W = m.W; Hh = m.H;
      if (!acc) acc = m.out; else for (let i = 0; i < acc.length; i++) acc[i] += m.out[i];
    }
    for (let i = 0; i < acc.length; i++) acc[i] /= P.length;
    return { out: acc, W, H: Hh };
  };
  const search = (f, px, py, rad) => {
    let cx = px, cy = py;
    if (s > 1) {
      const D = scaled(f);
      const R = Math.ceil(rad / s) + 1, X = Math.round(px / s), Y = Math.round(py / s);
      const m = peak(score(D, Tc, halfC, X - R, Y - R, X + R, Y + R), X - R, Y - R);
      cx = m.x * s + (s - 1) / 2; cy = m.y * s + (s - 1) / 2;
    }
    const P = (colour ? planes(f) : [f.gray]).map((g) => ({ g, w: f.w, h: f.h }));
    const R = s > 1 ? s + 1 : Math.ceil(rad), X = Math.round(cx), Y = Math.round(cy);
    return peak(score(P, T, half, X - R, Y - R, X + R, Y + R), X - R, Y - R);
  };
  const build = (f, x, y) => {
    const P = colour ? planes(f) : [f.gray];
    T = P.map((g) => zeroMean(patch(g, f.w, f.h, Math.round(x), Math.round(y), half)));
    const D = scaled(f);
    Tc = D.map((d) => zeroMean(patch(d.g, d.w, d.h, Math.round(x / s), Math.round(y / s), halfC)));
  };
  return {
    name: colour ? 'v2' : 'v2-gray',
    init(f, x, y, r) {
      r0 = r;
      col = makeColour(); col.init(f, x, y, r); colourOK = col.separation > 1.5;
      half = Math.max(5, Math.round(context * r));
      s = Math.max(1, Math.ceil((2 * half + 1) / 21));
      halfC = Math.max(3, Math.round(half / s));
      build(f, x, y);
    },
    step(f, px, py, rad) {
      let m = search(f, px, py, Math.max(rad, 3 * r0));
      if (m.score < 0.75) {
        const wide = search(f, px, py, Math.min(Math.max(f.w, f.h) / 3, Math.max(8 * r0, 3 * rad)));
        if (wide.score > m.score + 0.05) m = { ...wide, redetected: true };
      }
      if (m.score < 0.6 && colourOK) {
        // The look has changed (new surroundings, blur): find the object by its colour and start a new template there.
        const b = col.step(f, px, py, Math.max(rad, 3 * r0));
        if (b) { build(f, b.x, b.y); return { x: b.x, y: b.y, ok: true, score: m.score, redetected: true }; }
      }
      return { x: m.x, y: m.y, ok: m.score >= 0.6, score: m.score, redetected: m.redetected };
    },
  };
}

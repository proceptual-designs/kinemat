import { describe, expect, it } from 'vitest';
import { collision, constantVelocity, freeFall, G, LEFT_EDGE, pendulum, projectile, RIGHT_EDGE } from './scenes';

describe('sample animation physics', () => {
  it('projectile: rests, then constant horizontal speed and -g vertically in flight; bounces; leaves the frame', () => {
    const s = projectile();
    const dt = 1 / s.fps;
    const f = s.frames;
    const launch = Math.round(Number(s.truth.launchTime) * s.fps);
    expect(f[launch - 1]).toEqual(f[0]); // still before the throw
    const i = launch + 10;
    expect((f[i + 1]!.y - 2 * f[i]!.y + f[i - 1]!.y) / (dt * dt)).toBeCloseTo(-G, 6);
    expect((f[i + 1]!.x - f[i]!.x) / dt).toBeCloseTo(Number(s.truth.vx0), 6);
    // After the bounce it rises again with 0.75 of its landing speed, and the last frame is off screen.
    const b = Math.ceil(Number(s.truth.bounceTime) * s.fps) + 1;
    expect(f[b + 1]!.y).toBeGreaterThan(f[b]!.y);
    for (const p of f) expect(p.y).toBeGreaterThanOrEqual(0.05 - 1e-12);
    expect(300 * f.at(-1)!.x + 90).toBeGreaterThan(960 + 15);
    // After the bounce the ball leaves the floor at e = 0.75 of its landing speed, so its next
    // flight lasts 0.75 of the first and peaks at 0.75^2 of the first height.
    const t0 = Number(s.truth.launchTime);
    const vy = 5 * Math.sin((55 * Math.PI) / 180); // exact; the truth file rounds it
    const flight = (2 * vy) / G;
    const e = 0.75;
    // Check every frame of the second flight that is still in the scene against the exact parabola.
    for (let k = Math.ceil((t0 + flight) * s.fps); k < f.length; k++) {
      const tt = k / s.fps - t0 - flight;
      if (tt > e * flight) break;
      expect(f[k]!.y).toBeCloseTo(0.05 + e * vy * tt - 0.5 * G * tt * tt, 9);
    }
    expect(Number(s.truth.flightTime)).toBeCloseTo(flight, 4);
  });

  it('constant velocity: rests for 0.5 s, then the same step every frame until it leaves the frame', () => {
    const s = constantVelocity();
    const start = 0.5 * s.fps;
    const steps = s.frames.slice(1).map((p, i) => p.x - s.frames[i]!.x);
    steps.forEach((d, i) => (i < start ? expect(d).toBe(0) : expect(d * s.fps).toBeCloseTo(0.6, 9)));
    expect(s.frames.at(-1)!.x - 0.12).toBeGreaterThan(RIGHT_EDGE);
  });

  it('dropped ball: y = h - g t^2 / 2 until it lands, then bounces with e = 0.75', () => {
    const s = freeFall();
    expect(s.frames[30]!.y).toBeCloseTo(1.3 - 0.5 * G * 0.5 ** 2, 9);
    const peaks = String(s.truth.peakHeightsAboveContact).split(' ').map(Number);
    // The truth file keeps 9 significant figures.
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]! / peaks[i - 1]!).toBeCloseTo(0.75 ** 2, 7);
    expect(peaks.length).toBeGreaterThan(4);
    // The ball never goes below the floor, and it ends at rest on it.
    for (const p of s.frames) expect(p.y).toBeGreaterThanOrEqual(0.05 - 1e-12);
    expect(s.frames.at(-1)!.y).toBeCloseTo(0.05, 12);
  });

  it('collision: momentum and kinetic energy are the same before and after, and the carts never overlap', () => {
    const s = collision();
    const { massA: mA, massB: mB, vA, vAafter, vBafter } = s.truth as Record<string, number>;
    expect(mA! * vAafter! + mB! * vBafter!).toBeCloseTo(mA! * vA!, 8); // the truth file rounds to 9 decimals
    expect(0.5 * mA! * vAafter! ** 2 + 0.5 * mB! * vBafter! ** 2).toBeCloseTo(0.5 * mA! * vA! ** 2, 8);
    const gap = (0.24 + 0.3) / 2;
    s.frames.forEach((p, i) => expect(s.frames2![i]!.x - p.x).toBeGreaterThanOrEqual(gap - 1e-9));
    const last = s.frames.length - 1;
    expect((s.frames[last]!.x - s.frames[last - 1]!.x) * s.fps).toBeCloseTo(vAafter!, 9);
    expect((s.frames2![last]!.x - s.frames2![last - 1]!.x) * s.fps).toBeCloseTo(vBafter!, 9);
    // A rests for 0.5 s; at the end both carts are wholly out of the frame (A to the left, B to the right).
    expect(s.frames[15]!.x).toBe(s.frames[0]!.x);
    expect(s.frames[16]!.x).toBeGreaterThan(s.frames[0]!.x);
    expect(s.frames[last]!.x + 0.12).toBeLessThan(LEFT_EDGE);
    expect(s.frames2![last]!.x - 0.15).toBeGreaterThan(RIGHT_EDGE);
  });

  it('pendulum: a solid ball on a string; period a little longer than the small-angle value', () => {
    const s = pendulum();
    for (const p of s.frames) expect(Math.hypot(p.x - s.pivot![0], p.y - s.pivot![1])).toBeCloseTo(0.6, 9);
    const T = Number(s.truth.period);
    const T0 = Number(s.truth.smallAnglePeriod);
    // Amplitude: T0 (1 + theta0^2 / 16 + ...), about 1.2 % for 25 degrees; the ball's size
    // (I = m (L^2 + 2 r^2 / 5)): a factor sqrt(1 + 2 r^2 / (5 L^2)), about 0.09 %.
    const expected = T0 * (1 + (25 * Math.PI / 180) ** 2 / 16 + (11 / 3072) * (25 * Math.PI / 180) ** 4) * Math.sqrt(1 + (2 * 0.04 ** 2) / (5 * 0.6 ** 2));
    expect(T / expected).toBeCloseTo(1, 4);
  });
});

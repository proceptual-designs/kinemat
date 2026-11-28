import { describe, expect, it } from 'vitest';
import { constantVelocity, freeFall, G, pendulum, projectile } from './scenes';

describe('sample animation physics', () => {
  it('projectile: constant horizontal speed, vertical acceleration -g in flight', () => {
    const s = projectile();
    const dt = 1 / s.fps;
    const f = s.frames;
    const ay = (f[12]!.y - 2 * f[11]!.y + f[10]!.y) / (dt * dt);
    expect(ay).toBeCloseTo(-G, 6);
    expect((f[11]!.x - f[10]!.x) / dt).toBeCloseTo(Number(s.truth.vx0), 6);
    expect(f.at(-1)!.y).toBeCloseTo(f[0]!.y, 9); // lands back at launch height and stays
  });

  it('constant velocity: the same step every frame', () => {
    const s = constantVelocity();
    const steps = s.frames.slice(1).map((p, i) => p.x - s.frames[i]!.x);
    for (const d of steps) expect(d * s.fps).toBeCloseTo(0.6, 9);
  });

  it('free fall: y = h - g t^2 / 2 until it lands', () => {
    const s = freeFall();
    expect(s.frames[30]!.y).toBeCloseTo(1.3 - 0.5 * G * 0.5 ** 2, 9);
  });

  it('pendulum: string length fixed, period a little longer than the small-angle value', () => {
    const s = pendulum();
    for (const p of s.frames) expect(Math.hypot(p.x - s.pivot![0], p.y - s.pivot![1])).toBeCloseTo(0.6, 9);
    const T = Number(s.truth.period);
    const T0 = Number(s.truth.smallAnglePeriod);
    // Large-amplitude correction: T = T0 (1 + theta0^2 / 16 + ...) for 25 degrees, about 1.2 % longer.
    expect(T / T0).toBeGreaterThan(1.01);
    expect(T / T0).toBeLessThan(1.015);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sampleUrl, SAMPLES } from './samples';

describe('sample projects (FR-PRJ-06)', () => {
  it('lists the five samples in order (FR-PRJ-06 asks for projectile, constant velocity and pendulum)', () => {
    expect(SAMPLES.map((s) => s.id)).toEqual(['projectile', 'constant-velocity', 'free-fall', 'pendulum', 'collision']);
  });

  it('serves clips from the app base path', () => {
    expect(sampleUrl('pendulum', '/')).toBe('/sample-clips/pendulum.mp4');
    expect(sampleUrl('projectile', '/kinemat/')).toBe('/kinemat/sample-clips/projectile.mp4');
  });

  it.each(SAMPLES.map((s) => s.id))('%s: its truth file has the 1 m ruler at 300 px per metre', (id) => {
    const t = JSON.parse(readFileSync(`public/sample-clips/${id}.json`, 'utf8')) as {
      pxPerMetre: number;
      stick: { a: [number, number]; b: [number, number]; lengthM: number };
    };
    const px = Math.hypot(t.stick.b[0] - t.stick.a[0], t.stick.b[1] - t.stick.a[1]);
    expect(t.stick.lengthM).toBe(1);
    expect(px).toBeCloseTo(300, 6);
    expect(t.pxPerMetre).toBe(300);
  });
});

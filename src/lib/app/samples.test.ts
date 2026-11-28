import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pixelsPerMetre } from '../analysis/calibration';
import { readTruth, SampleError, sampleSetup, sampleUrl, SAMPLES } from './samples';

describe('sample projects (FR-PRJ-06)', () => {
  it('lists the five samples in order (FR-PRJ-06 asks for projectile, constant velocity and pendulum)', () => {
    expect(SAMPLES.map((s) => s.id)).toEqual(['projectile', 'constant-velocity', 'free-fall', 'pendulum', 'collision']);
  });

  it('serves files from the app base path', () => {
    expect(sampleUrl('pendulum', 'mp4', '/')).toBe('/sample-clips/pendulum.mp4');
    expect(sampleUrl('projectile', 'json', '/kinemat/')).toBe('/kinemat/sample-clips/projectile.json');
  });

  it.each(SAMPLES.map((s) => s.id))('%s: its truth file gives a 300 px per metre scale and the floor origin', (id) => {
    const truth = readTruth(JSON.parse(readFileSync(`public/sample-clips/${id}.json`, 'utf8')));
    const setup = sampleSetup(truth);
    expect(pixelsPerMetre(setup.calibration)).toBeCloseTo(300, 6);
    expect(setup.axes).toEqual({ origin: [90, 480], angleDeg: 0, grid: false });
  });

  it('refuses a damaged truth file with a typed reason', () => {
    expect(() => readTruth(null)).toThrow(SampleError);
    try {
      readTruth({});
    } catch (e) {
      expect((e as SampleError).reason).toBe('damaged');
    }
    expect(() => readTruth({ width: 1, height: 1, stick: { a: [0, 0], b: [1, 0], lengthM: 0 }, origin: { imageX: 0, imageY: 0 } })).toThrow();
    expect(() => readTruth({ width: 1, height: 1, stick: { a: [0], b: [1, 0], lengthM: 1 }, origin: { imageX: 0, imageY: 0 } })).toThrow();
  });
});

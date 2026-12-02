import { describe, expect, it } from 'vitest';
import { stepsDone } from './progress';
import { newProject, type Project, type Track } from './schema';

const media = { name: 'drop.mp4', bytes: 1000, mimeType: 'video/mp4', durationS: 1, sha256: 'a'.repeat(64), width: 640, height: 480 };
const track = (id: string, n: number): Track =>
  ({ id, name: id, colour: '#000', marks: Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i), [i, i]])), overlays: { trail: true, velocity: false, acceleration: false } }) as Track;
function project(): Project {
  const p = newProject('p1', media, '2026-12-03T00:00:00.000Z');
  p.media.ptsUs = Array.from({ length: 10 }, (_, i) => i * 33_333);
  p.clip = { start: 0, end: 9, step: 1, fps: null, t0Step: 0 };
  return p;
}

describe('stepsDone', () => {
  it('ticks nothing without a project, and only Clip and Axes on a fresh one', () => {
    expect(Object.values(stepsDone(undefined, true)).some(Boolean)).toBe(false);
    expect(stepsDone(project(), true)).toEqual({ clip: true, scale: false, axes: true, track: false, analyse: false, export: false });
    expect(stepsDone(project(), false).axes).toBe(false);
  });

  it('ticks Track at 3 marks in the clip', () => {
    const p = project();
    p.tracks = [track('a', 2)];
    expect(stepsDone(p, false).track).toBe(false);
    p.tracks = [track('a', 3)];
    expect(stepsDone(p, false).track).toBe(true);
  });

  it('ticks Analyse when a model is chosen for a tracked object, not for None or an untracked one', () => {
    const p = project();
    p.tracks = [track('a', 5), track('b', 1)];
    p.fits = [{ graph: 0, track: 'a', family: 'none' }];
    expect(stepsDone(p, false).analyse).toBe(false);
    p.fits = [{ graph: 0, track: 'b', family: 'quadratic' }];
    expect(stepsDone(p, false).analyse).toBe(false);
    p.fits = [{ graph: 0, track: 'gone', family: 'linear' }];
    expect(stepsDone(p, false).analyse).toBe(false);
    p.fits = [{ graph: 0, track: 'a', family: 'made-up' }];
    expect(stepsDone(p, false).analyse).toBe(false);
    p.fits = [{ graph: 0, track: 'a', family: 'quadratic' }];
    expect(stepsDone(p, false).analyse).toBe(true);
  });

  it('ticks Export once something was exported', () => {
    const p = project();
    expect(stepsDone(p, false).export).toBe(false);
    p.exported = '2026-12-03T01:00:00.000Z';
    expect(stepsDone(p, false).export).toBe(true);
  });
});

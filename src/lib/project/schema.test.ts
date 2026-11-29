import { describe, expect, it } from 'vitest';
import { migrateProject, nameFromFile, newProject, ProjectFormatError, SCHEMA_VERSION } from './schema';

const HASH = 'a'.repeat(64);
const media = { name: 'Ball toss.MP4', bytes: 1000, mimeType: 'video/mp4', durationS: 3.2, sha256: HASH, width: 1920, height: 1080 };

describe('nameFromFile', () => {
  it('drops the extension and any path', () => {
    expect(nameFromFile('IMG_0412.MOV')).toBe('IMG_0412');
    expect(nameFromFile('C:\\clips\\ball.toss.mp4')).toBe('ball.toss');
    expect(nameFromFile('.mp4')).toBe('.mp4');
    expect(nameFromFile('   ')).toBe('Untitled project');
  });
});

describe('newProject', () => {
  it('makes a valid, empty project', () => {
    const p = newProject('p1', media, '2026-11-28T00:00:00.000Z');
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.name).toBe('Ball toss');
    expect(p.media.file).toBe('media/Ball toss.MP4');
    expect(p.media.ptsUs).toEqual([]);
    expect(p.tracks).toEqual([]);
    expect(() => migrateProject(p)).not.toThrow();
  });
});

describe('migrateProject', () => {
  const good = () => newProject('p1', media, '2026-11-28T00:00:00.000Z');

  it('keeps fields it does not know about (DM-03)', () => {
    const p = { ...good(), futureThing: { a: 1 } };
    expect(migrateProject(p).futureThing).toEqual({ a: 1 });
  });

  it('refuses newer versions with a plain message', () => {
    expect(() => migrateProject({ ...good(), schemaVersion: SCHEMA_VERSION + 1 })).toThrow(/newer Kinemat/);
  });

  it('refuses things that are not projects', () => {
    expect(() => migrateProject(null)).toThrow(ProjectFormatError);
    expect(() => migrateProject([1, 2])).toThrow(ProjectFormatError);
    expect(() => migrateProject({ schemaVersion: '1' })).toThrow(/version/);
  });

  it('rejects damaged marks and hashes', () => {
    const bad = good();
    bad.tracks.push({ id: 't1', name: 'ball', colour: '#000', marks: { '12': [1, Number.NaN] }, overlays: { trail: true, velocity: false, acceleration: false } });
    expect(() => migrateProject(bad)).toThrow(/mark/);
    expect(() => migrateProject({ ...good(), media: { ...good().media, sha256: '../../etc' } })).toThrow(/hash/);
  });

  it('rejects a damaged graph (Analyse would fail on it), and keeps a saved estimator', () => {
    expect(() => migrateProject({ ...good(), graphs: [{ x: 't', y: 'y' }] })).toThrow(/graph/);
    expect(() => migrateProject({ ...good(), graphs: [{ x: 't', y: 'y', tracks: [1] }] })).toThrow(/graph/);
    expect(() => migrateProject({ ...good(), graphs: [{ x: 't', y: 'y', tracks: [], estimator: 5 }] })).toThrow(/graph/);
    const g = { x: 't', y: 'vy', tracks: ['a'], estimator: 'quadratic5' };
    expect(migrateProject({ ...good(), graphs: [g] }).graphs).toEqual([g]);
  });

  it('rejects damaged axes and calibration, and accepts a good calibration', () => {
    expect(() => migrateProject({ ...good(), axes: {} })).toThrow(/axes/);
    expect(() => migrateProject({ ...good(), axes: { origin: [1, 2], angleDeg: Number.NaN, grid: false } })).toThrow(/axes/);
    expect(() => migrateProject({ ...good(), calibration: { length: 1 } })).toThrow(/calibration/);
    expect(() => migrateProject({ ...good(), calibration: { a: [0, 0], b: [1, 1], length: { value: '1', unit: 'm' } } })).toThrow(/calibration length/);
    const cal = { a: [0, 0], b: [100, 0], length: { value: 2, unit: 'ft' } }; // an unknown unit is kept (DM-03)
    expect(migrateProject({ ...good(), calibration: cal }).calibration).toEqual(cal);
  });
});

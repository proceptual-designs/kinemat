import { describe, expect, it } from 'vitest';
import { cleanProjectName, suffixedName, MAX_PROJECT_NAME, migrateProject, nameFromFile, newProject, ProjectFormatError, SCHEMA_VERSION } from './schema';

const HASH = 'a'.repeat(64);
const media = { name: 'Ball toss.MP4', bytes: 1000, mimeType: 'video/mp4', durationS: 3.2, sha256: HASH, width: 1920, height: 1080 };

describe('cleanProjectName', () => {
  it('trims a typed name and cuts it to length; blank stays blank', () => {
    expect(cleanProjectName('  Lab 3: ball drop  ')).toBe('Lab 3: ball drop');
    expect(cleanProjectName('   ')).toBe('');
    expect(cleanProjectName('x'.repeat(250))).toHaveLength(MAX_PROJECT_NAME);
    expect(cleanProjectName('a'.repeat(199) + ' b')).toBe('a'.repeat(199));
    expect(cleanProjectName('a'.repeat(198) + '🚀🚀')).toBe('a'.repeat(198) + '🚀'); // 200 code units
    expect(cleanProjectName('a'.repeat(199) + '🚀')).toBe('a'.repeat(199)); // never half an emoji
    // Whatever it keeps passes the loader's check, so the project still opens after a reload.
    const long = newProject('p1', media, '2026-11-28T00:00:00.000Z');
    long.name = cleanProjectName('🚀'.repeat(150));
    expect(long.name).toHaveLength(200);
    expect(() => migrateProject(long)).not.toThrow();
  });

  it('keeps the suffix of a copy of a long name, and the name whole when it fits', () => {
    const wrap = (n: string) => `${n} (copy)`;
    expect(suffixedName('ball', wrap)).toBe('ball (copy)');
    const copy = suffixedName('x'.repeat(200), wrap);
    expect(copy).toHaveLength(MAX_PROJECT_NAME);
    expect(copy.endsWith(' (copy)')).toBe(true);
    expect(suffixedName('a'.repeat(192) + '🚀', wrap)).toBe('a'.repeat(192) + ' (copy)'); // no half emoji
  });

  it('keeps a name from a very long file name within the limit', () => {
    expect(nameFromFile('x'.repeat(300) + '.mp4')).toHaveLength(MAX_PROJECT_NAME);
  });
});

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

  it("keeps a track's choice to autotrack the centre; rejects a damaged one", () => {
    const track = (centre: unknown) => ({ id: 't1', name: 'can', colour: '#000', marks: {}, overlays: { trail: true, velocity: false, acceleration: false }, centre }) as never;
    const p = good();
    p.tracks.push(track(true));
    expect(migrateProject(p).tracks[0]!.centre).toBe(true);
    const bad = good();
    bad.tracks.push(track('yes'));
    expect(() => migrateProject(bad)).toThrow(/track/);
  });

  it("keeps a track's frames to check; rejects a damaged list", () => {
    const track = (check: unknown) => ({ id: 't1', name: 'ball', colour: '#000', marks: { '3': [1, 2], '5': [3, 4] }, overlays: { trail: true, velocity: false, acceleration: false }, check }) as never;
    const p = good();
    p.tracks.push(track([3, 5]));
    expect(migrateProject(p).tracks[0]!.check).toEqual([3, 5]);
    for (const bad of [[1.5], [-1], ['3'], 'all', [1, 2, 3], [5, 3], [3, 3]]) {
      const q = good();
      q.tracks.push(track(bad));
      expect(() => migrateProject(q)).toThrow(/track check/);
    }
  });

  it('keeps when the project was last exported; rejects a damaged time', () => {
    expect(migrateProject({ ...good(), exported: '2026-12-03T01:00:00.000Z' }).exported).toBe('2026-12-03T01:00:00.000Z');
    expect(() => migrateProject({ ...good(), exported: 'soon' })).toThrow(/dates/);
  });

  it('rejects a damaged graph (Analyse would fail on it), and keeps a saved estimator', () => {
    expect(() => migrateProject({ ...good(), graphs: [{ x: 't', y: 'y' }] })).toThrow(/graph/);
    expect(() => migrateProject({ ...good(), graphs: [{ x: 't', y: 'y', tracks: [1] }] })).toThrow(/graph/);
    expect(() => migrateProject({ ...good(), graphs: [{ x: 't', y: 'y', tracks: [], estimator: 5 }] })).toThrow(/graph/);
    const g = { x: 't', y: 'vy', tracks: ['a'], estimator: 'quadratic5' };
    expect(migrateProject({ ...good(), graphs: [g] }).graphs).toEqual([g]);
  });

  it('keeps a shared fit range, a saved view and the residuals choice; rejects damaged ones', () => {
    const g = { x: 't', y: 'y', tracks: ['a', 'b'], range: [0.1, 0.9], view: { x: [0, 1], y: [-2, 2] }, residuals: true };
    expect(migrateProject({ ...good(), graphs: [g] }).graphs).toEqual([g]);
    expect(() => migrateProject({ ...good(), graphs: [{ ...g, range: [1, 0] }] })).toThrow(/graph range/);
    expect(() => migrateProject({ ...good(), graphs: [{ ...g, range: [0, Number.NaN] }] })).toThrow(/graph range/);
    expect(() => migrateProject({ ...good(), graphs: [{ ...g, view: { x: [0, 1] } }] })).toThrow(/graph view/);
    expect(() => migrateProject({ ...good(), graphs: [{ ...g, residuals: 'yes' }] })).toThrow(/graph/);
  });

  it('keeps a model per track, and tolerates a fit with no track', () => {
    const fits = [
      { graph: 0, track: 'a', family: 'linear' },
      { graph: 0, track: 'b', family: 'quadratic', parameters: [1, 2, 3] },
      { graph: 0, family: 'cubic' }, // no track: kept, but Analyse does not use it
    ];
    expect(migrateProject({ ...good(), fits }).fits).toEqual(fits);
    expect(() => migrateProject({ ...good(), fits: [{ graph: 0, track: 3, family: 'linear' }] })).toThrow(/fit/);
    expect(() => migrateProject({ ...good(), fits: [{ graph: '0', track: 'a', family: 'linear' }] })).toThrow(/fit/);
    expect(() => migrateProject({ ...good(), fits: [null] })).toThrow(/fit/);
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

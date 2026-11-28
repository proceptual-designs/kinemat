import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { newProject } from '../project/schema';
import { bundleFileName, mediaEntryName, readBundle, writeBundle, BundleError } from './bundle';
import { readZip } from './zip';

const media = { name: 'Ball toss.mp4', bytes: 5000, mimeType: 'video/mp4', durationS: 2, sha256: 'b'.repeat(64), width: 320, height: 180 };
function project() {
  const p = newProject('p1', media, '2026-11-28T00:00:00.000Z');
  p.tracks = [{ id: 't', name: 'ball', colour: '#E69F00', marks: { '3': [10.5, 20.25] }, overlays: { trail: true, velocity: false, acceleration: false } }];
  p.calibration = { a: [0, 0], b: [100, 0], length: { value: 50, unit: 'cm' } };
  return p;
}
const video = new Blob([new Uint8Array(5000).fill(7)], { type: 'video/mp4' });

describe('.kinemat bundles (DM-04, FR-PRJ-04, AT-05)', () => {
  it('a whole-project file round-trips the analysis exactly, with the video', async () => {
    const thumb = new Blob([new Uint8Array([0xff, 0xd8, 0xff])]);
    const file = await writeBundle({ project: project(), media: video, thumbnail: thumb });
    const names = (await readZip(file)).map((e) => e.name);
    expect(names).toEqual(['project.json', 'media/Ball toss.mp4', 'thumbnail.jpg']);
    const back = await readBundle(file);
    expect(back.project.tracks).toEqual(project().tracks);
    expect(back.project.calibration).toEqual(project().calibration);
    expect(back.project.media.file).toBe('media/Ball toss.mp4');
    expect(back.media?.size).toBe(5000);
    expect(back.thumbnail?.size).toBe(3);
  });

  it('an analysis-only file has no video but keeps what is needed to find it', async () => {
    const file = await writeBundle({ project: project() });
    const back = await readBundle(file);
    expect(back.media).toBeNull();
    expect(back.project.media).toMatchObject({ name: 'Ball toss.mp4', bytes: 5000, durationS: 2, sha256: 'b'.repeat(64) });
    expect(file.size).toBeLessThan(5000);
  });

  it('refuses files that are not safe Kinemat projects (NFR-SEC-03)', async () => {
    await expect(readBundle(new Blob(['hello']))).rejects.toBeInstanceOf(BundleError);
    await expect(readBundle(new Blob([zipSync({ 'notes.txt': strToU8('x') })]))).rejects.toThrow(/no project.json/);
    await expect(readBundle(new Blob([zipSync({ 'project.json': strToU8('{"schemaVersion":1}') })]))).rejects.toThrow(/damaged/);
    await expect(readBundle(new Blob([zipSync({ 'project.json': strToU8('not json') })]))).rejects.toThrow(/damaged/);
    await expect(readBundle(new Blob(['x']), 0)).rejects.toThrow(/too large/);
    const twoVideos = zipSync({ 'project.json': strToU8(JSON.stringify(project())), 'media/a.mp4': [new Uint8Array(4), { level: 0 }], 'media/b.mp4': [new Uint8Array(4), { level: 0 }] });
    await expect(readBundle(new Blob([twoVideos]))).rejects.toThrow(/more than one video/);
  });

  it('refuses a project.json changed in transit, even when it still parses (checksum)', async () => {
    const bytes = new Uint8Array(await (await writeBundle({ project: project() })).arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    const at = text.indexOf('10.5'); // a mark coordinate
    bytes[at + 1] = '3'.charCodeAt(0); // 10.5 becomes 13.5: still valid JSON
    await expect(readBundle(new Blob([bytes]))).rejects.toThrow(/damaged/);
  });

  it('makes safe file names', () => {
    expect(bundleFileName({ ...project(), name: 'Ball: toss / 2?' }, false)).toBe('Ball toss 2.kinemat');
    expect(bundleFileName(project(), true)).toBe('Ball toss (analysis).kinemat');
    expect(mediaEntryName({ ...project(), media: { ...project().media, name: '../../evil.mp4' } })).toBe('media/evil.mp4');
  });
});

import { describe, expect, it } from 'vitest';
import { newProject } from '../project/schema';
import {
  activeProjects, binnedProjects, bytesFreedBy, daysLeft, duplicateRecord, isExpired, markCount,
  referencedMedia, unreferencedMedia, type ProjectRecord,
} from './rules';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 28, 12);
const iso = (ms: number) => new Date(ms).toISOString();

function rec(id: string, hash: string, opts: { modified?: number; deletedAt?: number; bytes?: number } = {}): ProjectRecord {
  const p = newProject(id, { name: `${id}.mp4`, bytes: opts.bytes ?? 100, mimeType: 'video/mp4', durationS: 1, sha256: hash.repeat(64), width: 640, height: 360 }, iso(opts.modified ?? NOW));
  return { project: p, deletedAt: opts.deletedAt === undefined ? null : iso(opts.deletedAt), thumbnail: null };
}

describe('bin timing', () => {
  it('counts down 30 days and expires after', () => {
    const r = rec('a', 'a', { deletedAt: NOW - 12 * DAY });
    expect(daysLeft(r, NOW)).toBe(18);
    expect(isExpired(r, NOW)).toBe(false);
    expect(isExpired(r, NOW + 18 * DAY)).toBe(true);
    expect(daysLeft(r, NOW + 40 * DAY)).toBe(0);
  });
  it('never expires projects that are not in the bin', () => {
    expect(isExpired(rec('a', 'a'), NOW + 999 * DAY)).toBe(false);
  });
});

describe('lists', () => {
  it('splits and orders projects and the bin', () => {
    const rs = [rec('old', 'a', { modified: NOW - DAY }), rec('new', 'b', { modified: NOW }), rec('gone', 'c', { deletedAt: NOW - DAY }), rec('gone2', 'd', { deletedAt: NOW })];
    expect(activeProjects(rs).map((r) => r.project.id)).toEqual(['new', 'old']);
    expect(binnedProjects(rs).map((r) => r.project.id)).toEqual(['gone2', 'gone']);
  });
});

describe('shared media', () => {
  it('keeps media used by any project, including binned ones', () => {
    const rs = [rec('a', 'a'), rec('b', 'b', { deletedAt: NOW })];
    expect(referencedMedia(rs)).toEqual(new Set(['a'.repeat(64), 'b'.repeat(64)]));
    expect(unreferencedMedia(['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)], rs)).toEqual(['c'.repeat(64)]);
  });

  it('counts only media that nothing else uses as freed', () => {
    const shared = rec('copy', 'a');
    const binned = [rec('orig', 'a', { deletedAt: NOW, bytes: 500 }), rec('solo', 'b', { deletedAt: NOW, bytes: 300 })];
    expect(bytesFreedBy(binned, [shared, ...binned])).toBe(300);
    expect(bytesFreedBy(binned, binned)).toBe(800);
  });
});

describe('duplicateRecord', () => {
  it('copies deeply, renames, and shares the media', () => {
    const r = rec('a', 'a', { modified: NOW - DAY });
    r.project.tracks.push({ id: 't1', name: 'ball', colour: '#000', marks: { '12': [1, 2] }, overlays: { trail: true, velocity: false, acceleration: false } });
    const d = duplicateRecord(r, 'b', 'a (copy)', iso(NOW));
    expect(d.project.id).toBe('b');
    expect(d.project.name).toBe('a (copy)');
    expect(d.project.media.sha256).toBe(r.project.media.sha256);
    d.project.tracks[0]!.marks['12'] = [9, 9];
    expect(r.project.tracks[0]!.marks['12']).toEqual([1, 2]);
    expect(markCount(d.project)).toBe(1);
  });

  it('starts the copy with its Export step unticked', () => {
    const r = rec('a', 'a', { modified: NOW - DAY });
    r.project.exported = iso(NOW - DAY);
    expect(duplicateRecord(r, 'b', 'a (copy)', iso(NOW)).project.exported).toBeUndefined();
    expect(r.project.exported).toBe(iso(NOW - DAY));
  });
});

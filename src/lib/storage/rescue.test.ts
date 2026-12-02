import { describe, expect, it } from 'vitest';
import { newProject } from '../project/schema';
import { clearRescue, rescueIds, takeRescue, writeRescue } from './rescue';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  quota = Infinity;
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new DOMException('full', 'QuotaExceededError');
    this.m.set(k, v);
  }
}

const media = { name: 'ball.mp4', bytes: 10, mimeType: 'video/mp4', durationS: 1, sha256: 'a'.repeat(64), width: 320, height: 180 };
const stored = '2026-11-28T10:00:00.000Z';
const at = Date.parse(stored);

describe('rescue copy', () => {
  it('brings back changes newer than the stored project (AT-07)', () => {
    const s = new MemoryStorage();
    const p = newProject('p1', media, stored);
    p.tracks = [{ id: 't', name: 'ball', colour: '#E69F00', marks: { '3': [1.5, 2.25] }, overlays: { trail: true, velocity: false, acceleration: false } }];
    p.modified = new Date(at + 1000).toISOString(); // stamped when the change was made
    writeRescue(p, at + 1000, s);
    const back = takeRescue('p1', stored, s);
    expect(back?.tracks[0]?.marks['3']).toEqual([1.5, 2.25]);
  });

  it('ignores and removes a rescue whose content is not newer than the stored project', () => {
    const s = new MemoryStorage();
    writeRescue(newProject('p1', media, stored), at + 99_999, s); // written late, but same content time
    expect(takeRescue('p1', stored, s)).toBeNull();
    expect(s.length).toBe(0);
  });

  it('keeps a newer rescue even if an older save finished after it was written', () => {
    // Content stamped at T+1 s, rescue written at T+2 s; the slow save of older content finished at T+3 s,
    // but that save carries the older content's own stamp (T), so the rescue still wins.
    const s = new MemoryStorage();
    const p = newProject('p1', media, stored);
    p.modified = new Date(at + 1000).toISOString();
    writeRescue(p, at + 2000, s);
    expect(takeRescue('p1', stored, s)).not.toBeNull();
  });

  it('keeps an export made just before the page closed (same content, so the same modified time)', () => {
    const s = new MemoryStorage();
    const saved = newProject('p1', media, stored);
    const p = newProject('p1', media, stored);
    p.exported = new Date(at + 1000).toISOString();
    writeRescue(p, at + 1000, s);
    expect(takeRescue('p1', saved, s)?.exported).toBe(p.exported);
    // Already saved with that export: nothing to bring back.
    writeRescue(p, at + 1000, s);
    expect(takeRescue('p1', { modified: stored, exported: p.exported }, s)).toBeNull();
  });

  it('lists rescue ids', () => {
    const s = new MemoryStorage();
    s.setItem('other', 'x');
    writeRescue(newProject('p1', media, stored), at, s);
    writeRescue(newProject('p2', media, stored), at, s);
    expect(rescueIds(s).sort()).toEqual(['p1', 'p2']);
    expect(rescueIds(null)).toEqual([]);
  });

  it('drops damaged or mismatched rescues', () => {
    const s = new MemoryStorage();
    s.setItem('kinemat:rescue:p1', '{not json');
    expect(takeRescue('p1', stored, s)).toBeNull();
    expect(s.length).toBe(0);
    const other = newProject('other', media, stored);
    other.modified = new Date(at + 5).toISOString();
    writeRescue(other, at + 5, s);
    s.setItem('kinemat:rescue:p1', s.getItem('kinemat:rescue:other')!);
    expect(takeRescue('p1', stored, s)).toBeNull();
  });

  it('never throws when storage is full or missing', () => {
    const s = new MemoryStorage();
    s.quota = 10;
    expect(() => writeRescue(newProject('p1', media, stored), at, s)).not.toThrow();
    expect(() => writeRescue(newProject('p1', media, stored), at, null)).not.toThrow();
    expect(takeRescue('p1', stored, null)).toBeNull();
    expect(() => clearRescue('p1', null)).not.toThrow();
  });
});

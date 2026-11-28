import { describe, expect, it } from 'vitest';
import { History, MERGE_MS } from './history';

describe('History', () => {
  it('AT-06: 50 edits, undo all, redo all, and the state matches at both ends', () => {
    const h = new History<number[]>();
    let state: number[] = [];
    for (let i = 0; i < 50; i++) {
      h.record(state, `edit ${i}`);
      state = [...state, i];
    }
    const end = state;
    for (let i = 49; i >= 0; i--) {
      const r = h.undo(state)!;
      expect(r.label).toBe(`edit ${i}`);
      state = r.state;
    }
    expect(state).toEqual([]);
    expect(h.canUndo).toBe(false);
    for (let i = 0; i < 50; i++) state = h.redo(state)!.state;
    expect(state).toEqual(end);
    expect(h.canRedo).toBe(false);
  });

  it('keeps at most `limit` steps and never fewer than 50', () => {
    expect(() => new History(10)).toThrow();
    const h = new History<number>(60);
    for (let i = 0; i < 80; i++) h.record(i, 'x');
    let s = 80;
    let n = 0;
    for (let r = h.undo(s); r; r = h.undo(s)) {
      s = r.state;
      n++;
    }
    expect(n).toBe(60);
    expect(s).toBe(20); // the oldest 20 were dropped
  });

  it('merges one gesture into one undo step', () => {
    const h = new History<string>();
    h.record('a', 'move stick', { key: 'stick', now: 0 });
    h.record('b', 'move stick', { key: 'stick', now: 100 });
    h.record('c', 'move stick', { key: 'stick', now: 200 });
    expect(h.undo('d')).toEqual({ state: 'a', label: 'move stick' });
    expect(h.canUndo).toBe(false);
  });

  it('does not merge different keys, slow repeats, or across an undo', () => {
    const h = new History<string>();
    h.record('a', 'axes', { key: 'axes', now: 0 });
    h.record('b', 'stick', { key: 'stick', now: 10 });
    h.record('c', 'stick', { key: 'stick', now: 10 + MERGE_MS + 1 });
    expect(h.undo('d')!.state).toBe('c');
    // Straight after an undo, the same key starts a new entry.
    h.record('c', 'stick', { key: 'stick', now: 10 + MERGE_MS + 2 });
    expect(h.undo('e')!.state).toBe('c');
    expect(h.undo('c')!.state).toBe('b');
    expect(h.undo('b')!.state).toBe('a');
  });

  it('a new change clears redo', () => {
    const h = new History<number>();
    h.record(0, 'one');
    h.undo(1);
    expect(h.canRedo).toBe(true);
    expect(h.redoLabel).toBe('one');
    h.record(0, 'two');
    expect(h.canRedo).toBe(false);
    expect(h.undoLabel).toBe('two');
  });
});

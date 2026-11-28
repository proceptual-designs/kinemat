import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosaver, type Autosaver } from './autosave';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createAutosaver', () => {
  it('saves the latest value once, after the delay', async () => {
    const saved: number[] = [];
    const a = createAutosaver(async (v: number) => void saved.push(v), { delayMs: 500 });
    a.change(1);
    a.change(2);
    await vi.advanceTimersByTimeAsync(499);
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(saved).toEqual([2]);
    expect(a.pending).toBe(false);
  });

  it('flush saves at once (pagehide)', async () => {
    const saved: number[] = [];
    const a = createAutosaver(async (v: number) => void saved.push(v));
    a.change(7);
    await a.flush();
    expect(saved).toEqual([7]);
  });

  it('saves well within the 2 second requirement (FR-PRJ-02)', async () => {
    const saved: number[] = [];
    const a = createAutosaver(async (v: number) => void saved.push(v));
    a.change(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(saved).toEqual([1]);
  });

  it('keeps saving during steady editing, not only after a pause (FR-PRJ-02)', async () => {
    // A student marking quickly changes the project more often than every 500 ms. A debounce that
    // restarted on each change would never save until they stopped.
    const saved: number[] = [];
    const a = createAutosaver(async (v: number) => void saved.push(v), { delayMs: 500 });
    for (let i = 1; i <= 30; i++) {
      a.change(i);
      await vi.advanceTimersByTimeAsync(100);
      if (i === 20) expect(saved.length).toBeGreaterThanOrEqual(3); // 2 s in
    }
    expect(saved.at(-1)).toBeGreaterThanOrEqual(26); // never more than 500 ms behind
  });

  it('never overlaps saves and keeps a change made during a save', async () => {
    let release!: () => void;
    const saved: number[] = [];
    const a = createAutosaver(async (v: number) => {
      saved.push(v);
      if (v === 1) await new Promise<void>((r) => (release = r));
    });
    a.change(1);
    const first = a.flush();
    a.change(2);
    const second = a.flush();
    expect(saved).toEqual([1]);
    release();
    await first;
    await second;
    expect(saved).toEqual([1, 2]);
  });

  it('is no longer pending when it reports a save (the header can say "All changes saved")', async () => {
    const seen: boolean[] = [];
    const a: Autosaver<number> = createAutosaver<number>(async () => undefined, {
      onSaved: (): void => void seen.push(a.pending),
    });
    a.change(1);
    await a.flush();
    expect(seen).toEqual([false]);
  });

  it('keeps the change pending and reports errors', async () => {
    const errors: unknown[] = [];
    let fail = true;
    const saved: number[] = [];
    const a = createAutosaver(async (v: number) => {
      if (fail) throw new Error('full');
      saved.push(v);
    }, { onError: (e) => errors.push(e) });
    a.change(5);
    await a.flush();
    expect(errors).toHaveLength(1);
    expect(a.pending).toBe(true);
    fail = false;
    await a.flush();
    expect(saved).toEqual([5]);
    expect(a.pending).toBe(false);
  });

  it('retries a failed save by itself, backing off', async () => {
    let failures = 2;
    const saved: number[] = [];
    const errors: unknown[] = [];
    const a = createAutosaver(async (v: number) => {
      if (failures-- > 0) throw new Error('busy');
      saved.push(v);
    }, { delayMs: 500, onError: (e) => errors.push(e) });
    a.change(9);
    await vi.advanceTimersByTimeAsync(500); // first try fails
    expect(errors).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000); // retry after 2 s fails
    expect(errors).toHaveLength(2);
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(4000); // then after 4 s it works
    expect(saved).toEqual([9]);
    expect(a.pending).toBe(false);
  });

  it('tells the saver which attempts are retries, and a new change cuts the backoff short', async () => {
    let fail = true;
    const calls: { v: number; retry: boolean }[] = [];
    const a = createAutosaver(async (v: number, info) => {
      calls.push({ v, retry: info.retry });
      if (fail) throw new Error('full');
    }, { delayMs: 500 });
    a.change(1);
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual([{ v: 1, retry: false }, { v: 1, retry: true }]);
    // Now backing off 4 s; the student frees space and edits: saved 500 ms later, not 4 s.
    fail = false;
    a.change(2);
    await vi.advanceTimersByTimeAsync(500);
    expect(calls.at(-1)).toEqual({ v: 2, retry: false });
    expect(a.pending).toBe(false);
  });
});

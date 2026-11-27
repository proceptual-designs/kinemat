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
});

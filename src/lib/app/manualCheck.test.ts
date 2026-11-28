import { describe, expect, it } from 'vitest';
import { manualCheck, type Registration, type WorkerLike } from './manualCheck';

class FakeWorker implements WorkerLike {
  state = 'installing';
  private listeners = new Set<() => void>();
  addEventListener(_: 'statechange', l: () => void) {
    this.listeners.add(l);
  }
  removeEventListener(_: 'statechange', l: () => void) {
    this.listeners.delete(l);
  }
  become(state: string) {
    this.state = state;
    this.listeners.forEach((l) => l());
  }
  get listening() {
    return this.listeners.size;
  }
}

function reg(update: () => Promise<unknown>, after: { installing?: WorkerLike; waiting?: WorkerLike } = {}): Registration {
  const r: Registration = {
    installing: null,
    waiting: null,
    update: () =>
      update().then((v) => {
        r.installing = after.installing ?? null;
        r.waiting = after.waiting ?? null;
        return v;
      }),
  };
  return r;
}

describe('Check for updates (never hangs or throws on a bad network)', () => {
  it('says offline without asking the network', async () => {
    let asked = false;
    const r = reg(async () => (asked = true));
    expect(await manualCheck(r, false)).toBe('offline');
    expect(asked).toBe(false);
  });

  it('is up to date when the server has nothing newer', async () => {
    expect(await manualCheck(reg(async () => undefined), true)).toBe('current');
  });

  it('finds a new version that installs and waits', async () => {
    const w = new FakeWorker();
    const r = reg(async () => undefined, { installing: w });
    const result = manualCheck(r, true);
    setTimeout(() => {
      r.installing = null;
      r.waiting = w;
      w.become('installed');
    }, 10);
    expect(await result).toBe('ready');
    expect(w.listening).toBe(0); // cleaned up
  });

  it('does not call the first install (getting ready offline) an update', async () => {
    const w = new FakeWorker();
    const r = reg(async () => undefined, { installing: w });
    const result = manualCheck(r, true);
    setTimeout(() => {
      r.installing = null;
      w.become('activated'); // the first worker never waits
    }, 10);
    expect(await result).toBe('current');
  });

  it('reports one already waiting straight away', async () => {
    const r = reg(async () => undefined);
    r.waiting = new FakeWorker();
    expect(await manualCheck(r, true)).toBe('ready');
  });

  it('gives up on a server that never answers, after the time limit', async () => {
    const t0 = Date.now();
    expect(await manualCheck(reg(() => new Promise(() => undefined)), true, 50)).toBe('failed');
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('reports a failed request (a dropped connection) without throwing', async () => {
    expect(await manualCheck(reg(() => Promise.reject(new TypeError('Failed to fetch'))), true)).toBe('failed');
  });

  it('says the new version is still downloading when its install outlasts the limit', async () => {
    const w = new FakeWorker();
    expect(await manualCheck(reg(async () => undefined, { installing: w }), true, 50)).toBe('downloading');
    expect(w.listening).toBe(0);
  });

  it('reports a new version that failed to install', async () => {
    const w = new FakeWorker();
    const result = manualCheck(reg(async () => undefined, { installing: w }), true);
    setTimeout(() => w.become('redundant'), 10);
    expect(await result).toBe('failed');
  });

  it('copes with no service worker at all (a private window)', async () => {
    expect(await manualCheck(null, true)).toBe('unavailable');
  });
});

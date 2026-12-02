import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdRepeat, readyGate } from './holdRepeat';

describe('readyGate (NFR-PERF-01)', () => {
  it('always lets the first press through', () => {
    const go = readyGate(() => false);
    expect(go(false)).toBe(true);
    expect(go(false)).toBe(true);
  });

  it('lets a repeat through only once the screen is ready', () => {
    let ready = false;
    const go = readyGate(() => ready);
    expect(go(true)).toBe(false);
    expect(go(true)).toBe(false);
    ready = true;
    expect(go(true)).toBe(true);
  });

  it('never stalls a hold for good: after maxWaits skipped repeats it moves on', () => {
    const go = readyGate(() => false, 3);
    expect([go(true), go(true), go(true), go(true), go(true), go(true)]).toEqual([false, false, true, false, false, true]);
  });

  it('starts counting again after a step', () => {
    let ready = false;
    const go = readyGate(() => ready, 3);
    expect(go(true)).toBe(false);
    ready = true;
    expect(go(true)).toBe(true);
    ready = false;
    expect([go(true), go(true), go(true)]).toEqual([false, false, true]);
  });
});

/** A stand-in for a button: an EventTarget with the few element methods holdRepeat uses. */
function fakeButton() {
  const node = new EventTarget() as EventTarget & { getAttribute: (n: string) => string | null; setPointerCapture: () => void; disabled: boolean };
  node.getAttribute = () => null;
  node.setPointerCapture = () => {};
  node.disabled = false;
  return node;
}
function pointer(type: string): Event {
  return Object.assign(new Event(type, { cancelable: true }), { button: 0, pointerId: 1 });
}
function key(k: string, repeat: boolean): Event {
  return Object.assign(new Event('keydown', { cancelable: true }), { key: k, repeat });
}

describe('holdRepeat tells its callback whether a call is a repeat', () => {
  const win = new EventTarget();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
    vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('pointer: false on the press, then true every 80 ms after 400 ms, until released', () => {
    const node = fakeButton();
    const calls: boolean[] = [];
    const action = holdRepeat(node as unknown as HTMLElement, (r) => calls.push(r));
    node.dispatchEvent(pointer('pointerdown'));
    expect(calls).toEqual([false]);
    vi.advanceTimersByTime(399);
    expect(calls).toEqual([false]);
    vi.advanceTimersByTime(1 + 80 * 3);
    expect(calls).toEqual([false, true, true, true]);
    win.dispatchEvent(pointer('pointerup'));
    vi.advanceTimersByTime(800);
    expect(calls).toHaveLength(4);
    action.destroy();
  });

  it('keyboard: the key repeat flag is passed on', () => {
    const node = fakeButton();
    const calls: boolean[] = [];
    const action = holdRepeat(node as unknown as HTMLElement, (r) => calls.push(r));
    node.dispatchEvent(key('Enter', false));
    node.dispatchEvent(key('Enter', true));
    node.dispatchEvent(key(' ', true));
    node.dispatchEvent(key('a', true));
    expect(calls).toEqual([false, true, true]);
    action.destroy();
  });
});

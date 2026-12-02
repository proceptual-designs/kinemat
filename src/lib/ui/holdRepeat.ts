/**
 * Svelte action: run `fn` on press, then repeat while held (UX-03 "repeat when held").
 *
 * Pointer: runs at once, repeats after 400 ms, then every 80 ms, until released. Keyboard: Enter
 * or Space runs once per keydown, so holding the key repeats at the keyboard's own rate.
 * `fn` is told whether the call is a repeat, so it can skip a repeat it cannot keep up with (the
 * frame buttons wait for the frame on screen to be decoded, so a slow device never piles up
 * steps; NFR-PERF-01). The first press always counts.
 * The button is treated as unavailable when `aria-disabled="true"` (used instead of `disabled`,
 * which would drop keyboard focus at the first or last frame) or `disabled`; repeating stops
 * as soon as it becomes unavailable. Releases are also watched on the window, because a button
 * that becomes unavailable mid-hold may not receive its pointerup.
 */
export function holdRepeat(node: HTMLElement, fn: (repeat: boolean) => void) {
  let current = fn;
  let delay: ReturnType<typeof setTimeout> | null = null;
  let interval: ReturnType<typeof setInterval> | null = null;

  const unavailable = () => node.getAttribute('aria-disabled') === 'true' || (node as HTMLButtonElement).disabled;

  const stop = () => {
    if (delay) clearTimeout(delay);
    if (interval) clearInterval(interval);
    delay = interval = null;
    removeEventListener('pointerup', stop);
    removeEventListener('pointercancel', stop);
  };
  const repeat = () => {
    if (unavailable()) stop();
    else current(true);
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || unavailable()) return;
    e.preventDefault();
    node.setPointerCapture?.(e.pointerId);
    current(false);
    stop();
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
    delay = setTimeout(() => (interval = setInterval(repeat, 80)), 400);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); // no separate click; each keydown (including auto-repeat) steps once
    if (!unavailable()) current(e.repeat);
  };
  const keyUp = (e: KeyboardEvent) => {
    if (e.key === ' ') e.preventDefault(); // Space would otherwise click on release
  };
  const noMenu = (e: Event) => e.preventDefault();

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerup', stop);
  node.addEventListener('pointercancel', stop);
  node.addEventListener('lostpointercapture', stop);
  node.addEventListener('keydown', key);
  node.addEventListener('keyup', keyUp);
  node.addEventListener('contextmenu', noMenu);

  return {
    update(next: (repeat: boolean) => void) {
      current = next;
    },
    destroy() {
      stop();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointerup', stop);
      node.removeEventListener('pointercancel', stop);
      node.removeEventListener('lostpointercapture', stop);
      node.removeEventListener('keydown', key);
      node.removeEventListener('keyup', keyUp);
      node.removeEventListener('contextmenu', noMenu);
    },
  };
}

/**
 * Gate for a held button that should not run ahead of the screen: the first press always passes,
 * and a repeat passes once `ready()` is true, or after `maxWaits` repeats have been skipped in a
 * row (about 2 s at 80 ms), so a frame that will never be ready (dropped from the cache, or failed
 * to decode) cannot stop a hold for good. Returns whether this call should act.
 */
export function readyGate(ready: () => boolean, maxWaits = 25): (repeat: boolean) => boolean {
  let waits = 0;
  return (repeat) => {
    if (!repeat || ready() || ++waits >= maxWaits) {
      waits = 0;
      return true;
    }
    return false;
  };
}

/**
 * Svelte action: run `fn` on press, then repeat while held (UX-03 "repeat when held").
 *
 * Pointer: runs at once, repeats after 400 ms, then every 80 ms, until released. Keyboard: Enter
 * or Space runs once per keydown, so holding the key repeats at the keyboard's own rate.
 * The button is treated as unavailable when `aria-disabled="true"` (used instead of `disabled`,
 * which would drop keyboard focus at the first or last frame) or `disabled`; repeating stops
 * as soon as it becomes unavailable. Releases are also watched on the window, because a button
 * that becomes unavailable mid-hold may not receive its pointerup.
 */
export function holdRepeat(node: HTMLElement, fn: () => void) {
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
    else current();
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || unavailable()) return;
    e.preventDefault();
    node.setPointerCapture?.(e.pointerId);
    current();
    stop();
    addEventListener('pointerup', stop);
    addEventListener('pointercancel', stop);
    delay = setTimeout(() => (interval = setInterval(repeat, 80)), 400);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); // no separate click; each keydown (including auto-repeat) steps once
    if (!unavailable()) current();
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
    update(next: () => void) {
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

/**
 * Svelte action: run `fn` on press, then repeat while held (UX-03 "repeat when held").
 * Pointer presses start at once, repeat after 400 ms, then every 80 ms. Keyboard activation
 * (Enter or Space on the button) runs once per key press; the key's own auto-repeat repeats it.
 */
export function holdRepeat(node: HTMLElement, fn: () => void) {
  let current = fn;
  let delay: ReturnType<typeof setTimeout> | null = null;
  let interval: ReturnType<typeof setInterval> | null = null;

  const stop = () => {
    if (delay) clearTimeout(delay);
    if (interval) clearInterval(interval);
    delay = interval = null;
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (node as HTMLButtonElement).disabled) return;
    e.preventDefault();
    node.setPointerCapture?.(e.pointerId);
    current();
    stop();
    delay = setTimeout(() => (interval = setInterval(() => current(), 80)), 400);
  };
  const click = (e: MouseEvent) => {
    if (e.detail === 0) current(); // keyboard "click"; pointer presses are handled on pointerdown
  };

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerup', stop);
  node.addEventListener('pointercancel', stop);
  node.addEventListener('lostpointercapture', stop);
  node.addEventListener('click', click);
  node.addEventListener('contextmenu', (e) => e.preventDefault());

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
      node.removeEventListener('click', click);
    },
  };
}

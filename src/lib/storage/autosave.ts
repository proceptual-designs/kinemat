/**
 * Autosave (FR-PRJ-02): save at most `delayMs` after the first unsaved change, and immediately on `flush()`
 * (call it on visibilitychange and pagehide). Saves never overlap; a change made during a
 * save is saved again afterwards. Errors go to `onError`; the change stays pending and is
 * retried on its own after 2 s, then 4 s, and so on up to 30 s.
 */
export interface Autosaver<T> {
  /** Record the latest value to save. */
  change(value: T): void;
  /** Save any pending value now. Resolves when it is written (or failed). */
  flush(): Promise<void>;
  /** True while a change has not been written yet. */
  readonly pending: boolean;
  dispose(): void;
}

export function createAutosaver<T>(
  /** `retry` is true when this attempt is an automatic retry after a failure (keep it quiet). */
  save: (value: T, info: { retry: boolean }) => Promise<void>,
  opts: { delayMs?: number; onError?: (err: unknown) => void; onSaved?: () => void } = {},
): Autosaver<T> {
  const delay = opts.delayMs ?? 500;
  const FIRST_RETRY = 2000;
  let retry = FIRST_RETRY;
  let latest: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let disposed = false;
  /** The pending timer is a backoff retry, not a normal save. */
  let retryTimer = false;

  const run = async (): Promise<void> => {
    const isRetry = retryTimer;
    retryTimer = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (running) {
      await running;
      return run();
    }
    if (!latest) return;
    const { value } = latest;
    latest = null;
    let failure: { err: unknown } | null = null;
    running = (async () => {
      try {
        await save(value, { retry: isRetry });
      } catch (err) {
        if (!latest) latest = { value };
        failure = { err };
      }
    })();
    try {
      await running;
    } finally {
      running = null;
    }
    // Report only once the save has fully finished, so `pending` is accurate inside the callbacks.
    if (failure) {
      opts.onError?.((failure as { err: unknown }).err);
      if (!timer && !disposed) {
        timer = setTimeout(() => void run(), retry);
        retryTimer = true;
      }
      retry = Math.min(retry * 2, 30_000);
    } else {
      retry = FIRST_RETRY;
      opts.onSaved?.();
    }
  };

  return {
    change(value: T) {
      latest = { value };
      // Not a debounce: the timer runs from the first unsaved change, so steady editing (marking
      // quickly, dragging) still saves every `delay` ms instead of waiting for a pause.
      // A new change replaces a long backoff wait: the student may have just freed space.
      if (timer && retryTimer) {
        clearTimeout(timer);
        timer = null;
        retryTimer = false;
      }
      timer ??= setTimeout(() => void run(), delay);
    },
    flush: run,
    get pending() {
      return latest !== null || running !== null;
    },
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

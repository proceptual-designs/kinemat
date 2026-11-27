/**
 * Autosave (FR-PRJ-02): save shortly after the last change, and immediately on `flush()`
 * (call it on visibilitychange and pagehide). Saves never overlap; a change made during a
 * save is saved again afterwards. Errors go to `onError` and the change stays pending.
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
  save: (value: T) => Promise<void>,
  opts: { delayMs?: number; onError?: (err: unknown) => void; onSaved?: () => void } = {},
): Autosaver<T> {
  const delay = opts.delayMs ?? 500;
  let latest: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;

  const run = async (): Promise<void> => {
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
    running = (async () => {
      try {
        await save(value);
        opts.onSaved?.();
      } catch (err) {
        if (!latest) latest = { value };
        opts.onError?.(err);
      }
    })();
    try {
      await running;
    } finally {
      running = null;
    }
  };

  return {
    change(value: T) {
      latest = { value };
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void run(), delay);
    },
    flush: run,
    get pending() {
      return latest !== null || running !== null;
    },
    dispose() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

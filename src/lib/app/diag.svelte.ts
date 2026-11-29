/**
 * Performance readout for real-device checks (AT-12, NFR-PERF-01 to -05). Always recorded (a few
 * numbers, capped), shown only with `?diag=1` in the address, and readable by tests as
 * `window.kinematDiag`. Nothing is sent anywhere.
 */
const CAP = 300;

export const diag = $state({
  /** Show the overlay. */
  on: false,
  /** ms from navigation start to a usable Home screen (NFR-PERF-04). */
  startMs: 0,
  /** ms from opening a project to its first frame on screen (NFR-PERF-05). */
  firstFrameMs: 0,
  /** performance.now() when the current project was opened (0 once its first frame is shown). */
  openedAt: 0,
  /** ms per frame step, request to frame drawn (NFR-PERF-01). */
  stepsMs: [] as number[],
  /** ms from tap (or Enter) to the mark drawn (NFR-PERF-02). */
  marksMs: [] as number[],
  /** The video decoder of the open project: a WebCodecs hardwareAcceleration value, or 'element'. */
  decoder: '',
});

export function initDiag(): void {
  try {
    diag.on = new URLSearchParams(location.search).has('diag');
  } catch {
    diag.on = false;
  }
  (globalThis as unknown as { kinematDiag: typeof diag }).kinematDiag = diag;
}

export function record(list: 'stepsMs' | 'marksMs', ms: number): void {
  const a = diag[list];
  a.push(Math.round(ms * 10) / 10);
  if (a.length > CAP) a.splice(0, a.length - CAP);
}

/** Time from now until the next frame has been painted (two animation frames). */
export function afterPaint(t0: number, done: (ms: number) => void): void {
  requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - t0)));
}

/** The p-th percentile (0 to 100) of a list, by nearest rank; NaN when empty. */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}

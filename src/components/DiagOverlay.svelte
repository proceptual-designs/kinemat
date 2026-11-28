<script lang="ts">
  /** `?diag=1` readout of the performance targets (AT-12), for checking on real devices. */
  import { diag, percentile } from '../lib/app/diag.svelte';

  const ms = (v: number) => (Number.isFinite(v) ? `${Math.round(v)} ms` : '—');
  let heap = $state('');
  $effect(() => {
    const id = setInterval(() => {
      const m = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      heap = m ? `${Math.round(m.usedJSHeapSize / 1e6)} MB` : 'n/a';
    }, 1000);
    return () => clearInterval(id);
  });
</script>

<aside class="diag" aria-label="Performance readout">
  <div>start {ms(diag.startMs)} <span>(target 3000)</span></div>
  <div>first frame {ms(diag.firstFrameMs)} <span>(5000)</span></div>
  <div>step p50 {ms(percentile(diag.stepsMs, 50))} · p95 {ms(percentile(diag.stepsMs, 95))} <span>(100, n={diag.stepsMs.length})</span></div>
  <div>mark p95 {ms(percentile(diag.marksMs, 95))} <span>(50, n={diag.marksMs.length})</span></div>
  <div>JS heap {heap}</div>
</aside>

<style>
  .diag {
    position: fixed; left: 4px; bottom: 4px; z-index: 50; padding: 4px 8px; border-radius: 6px; pointer-events: none;
    background: rgba(0, 0, 0, 0.75); color: #fff; font: 11px/1.35 ui-monospace, monospace;
  }
  span { opacity: 0.7; }
</style>

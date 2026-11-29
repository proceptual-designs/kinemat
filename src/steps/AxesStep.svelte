<script lang="ts">
  /** Axes step panel (FR-CAL-02, -04): the +x angle (typed or nudged), snap to 5 degrees and the
   *  grid. The origin and angle are also dragged on the video (AxesOverlay). */
  import { normaliseAngle, stepAngle } from '../lib/analysis/calibration';
  import { t } from '../lib/i18n';
  import type { Axes } from '../lib/project/schema';
  import { holdRepeat } from '../lib/ui/holdRepeat';

  let { axes, snap = $bindable(false), onchange }: { axes: Axes; snap?: boolean; onchange: (a: Axes) => void } = $props();

  const by = $derived(snap ? 5 : 1);
  let text = $state('');
  $effect(() => {
    text = axes.angleDeg.toFixed(1);
  });

  const setAngle = (deg: number) => {
    const a = normaliseAngle(deg);
    if (a !== axes.angleDeg) onchange({ ...axes, angleDeg: a });
  };
  const turn = (dir: 1 | -1) => setAngle(snap ? stepAngle(axes.angleDeg, dir) : axes.angleDeg + dir);

  function commit() {
    const v = Number.parseFloat(text.replace(',', '.'));
    if (Number.isFinite(v)) setAngle(Math.round(v * 10) / 10); // a typed angle is taken as typed, not snapped
    text = axes.angleDeg.toFixed(1);
  }
</script>

<section class="panel" aria-label={t('axes.settings')}>
  <div class="field">
    <label class="lab" for="a-ang">{t('axes.angle')}</label>
    <div class="row">
      <button type="button" class="mini" aria-label={t('axes.less', { n: by })} use:holdRepeat={() => turn(-1)}>−</button>
      <input id="a-ang" class="num" inputmode="decimal" autocomplete="off" bind:value={text} onchange={commit} />
      <button type="button" class="mini" aria-label={t('axes.more', { n: by })} use:holdRepeat={() => turn(1)}>+</button>
    </div>
  </div>
  <div class="checks">
    <label class="chk"><input type="checkbox" bind:checked={snap} />{t('axes.snap')}</label>
    <label class="chk"><input type="checkbox" checked={axes.grid} onchange={(e) => onchange({ ...axes, grid: e.currentTarget.checked })} />{t('axes.grid')}</label>
  </div>
</section>

<style>
  .panel { padding: 10px 16px 12px; display: flex; flex-direction: column; gap: 6px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .lab { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
  .row { display: flex; gap: 6px; }
  .mini {
    flex: none; width: var(--tap); height: var(--tap); padding: 0; border-radius: 10px; border: 1px solid var(--line-strong);
    background: var(--surface); color: var(--brand); font-size: 1.25rem; font-weight: 600;
    touch-action: manipulation; user-select: none; -webkit-user-select: none;
  }
  .num {
    flex: 1; min-width: 0; height: var(--tap); border: 1px solid var(--line-strong); border-radius: 10px; padding: 0 10px;
    font: inherit; font-size: 1rem; text-align: center; background: var(--surface); color: var(--ink);
  }
  .checks { display: flex; flex-wrap: wrap; gap: 0 20px; }
  .chk { display: flex; align-items: center; gap: 10px; min-height: var(--tap); font-size: 0.9375rem; }
  .chk input { width: 24px; height: 24px; margin: 0; accent-color: var(--brand); }
</style>

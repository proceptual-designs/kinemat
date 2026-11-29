<script lang="ts">
  /** Scale step panel (FR-CAL-01, -06): the stick's real length and unit, the resulting scale,
   *  and the plane-of-motion reminder. The stick itself is dragged on the video (ScaleOverlay). */
  import { LENGTH_UNITS, isLengthUnit, lengthInMetres, pixelsPerMetre } from '../lib/analysis/calibration';
  import { t } from '../lib/i18n';
  import type { Calibration } from '../lib/project/schema';

  let { cal, set, onchange }: { cal: Calibration; set: boolean; onchange: (c: Calibration) => void } = $props();

  const ppm = $derived(pixelsPerMetre(cal));
  const lengthOk = $derived(lengthInMetres(cal.length) !== null);
  // A unit from a newer file is kept and shown, not silently replaced by 'm' (DM-03).
  const units = $derived(isLengthUnit(cal.length.unit) ? Object.keys(LENGTH_UNITS) : [...Object.keys(LENGTH_UNITS), cal.length.unit]);
  // Only a change to the length itself resets the box, so dragging the stick never wipes what
  // the student is typing.
  const value = $derived(cal.length.value);
  let text = $state('');
  $effect(() => {
    text = String(value);
  });

  function commitLength() {
    const v = Number.parseFloat(text.replace(',', '.'));
    if (Number.isFinite(v) && v > 0 && v < 1e6) {
      if (v !== cal.length.value) onchange({ ...cal, length: { ...cal.length, value: v } });
    }
    text = String(cal.length.value); // put back a value that was not a length
  }
  function commitUnit(u: string) {
    if (isLengthUnit(u) && u !== cal.length.unit) onchange({ ...cal, length: { ...cal.length, unit: u } });
  }
</script>

<section class="panel" aria-label={t('scale.settings')}>
  <div class="two">
    <div class="field">
      <label class="lab" for="s-len">{t('scale.length')}</label>
      <input id="s-len" class="num" inputmode="decimal" autocomplete="off" bind:value={text} onchange={commitLength} />
    </div>
    <div class="field">
      <label class="lab" for="s-unit">{t('scale.unit')}</label>
      <select id="s-unit" class="num" value={cal.length.unit} onchange={(e) => commitUnit(e.currentTarget.value)}>
        {#each units as u}<option value={u}>{u}</option>{/each}
      </select>
    </div>
  </div>

  <!-- Not a live region: it changes on every pointer move while an end is dragged. -->
  <p class="readout">
    {#if !lengthOk}{t('scale.badLength')}{:else if ppm === null}{t('scale.tooShort')}{:else if !set}{t('scale.notSet')}{:else}{t('scale.readout', { s: ppm.toFixed(1) })}{/if}
  </p>

  <aside class="note">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
    <span>{t('scale.plane')}</span>
  </aside>
</section>

<style>
  .panel { padding: 10px 16px 12px; display: flex; flex-direction: column; gap: 8px; }
  .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .lab { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
  .num {
    width: 100%; height: var(--tap); border: 1px solid var(--line-strong); border-radius: 10px; padding: 0 10px;
    font: inherit; font-size: 1rem; background: var(--surface); color: var(--ink);
  }
  .readout { margin: 0; font-size: 0.875rem; color: var(--ink-2); }
  .note {
    display: flex; gap: 10px; padding: 8px 12px; border-radius: 10px; background: var(--info-bg); border: 1px solid var(--info-line);
    font-size: 0.875rem; line-height: 1.4; color: var(--ink);
  }
  .note svg { flex: none; margin-top: 1px; color: var(--brand); }
</style>

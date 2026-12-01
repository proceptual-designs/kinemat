<script lang="ts">
  /** Scale step panel (FR-CAL-01, -06): the stick's real length and unit, the resulting scale,
   *  and the plane-of-motion reminder. The stick itself is dragged on the video (ScaleOverlay). */
  import { untrack } from 'svelte';
  import { MAX_UNIT_LENGTH, STANDARD_UNITS, cleanUnit, isStandardUnit, lengthOk, pixelsPerUnit } from '../lib/analysis/calibration';
  import { t } from '../lib/i18n';
  import type { Calibration } from '../lib/project/schema';

  let { cal, set, onchange }: { cal: Calibration; set: boolean; onchange: (c: Calibration) => void } = $props();

  /** Results stay in the stick's unit: m, cm, mm, in, ft, or the student's own (FR-ANL-10). */
  const ppu = $derived(pixelsPerUnit(cal));
  const okLength = $derived(lengthOk(cal.length));
  // Only a change to the length itself resets the box, so dragging the stick never wipes what
  // the student is typing.
  const value = $derived(cal.length.value);
  let text = $state('');
  $effect(() => {
    text = String(value);
  });

  /** "Other" is chosen in the list: the stored unit is not a standard one, or the student just picked it. */
  const OTHER = '*other'; // never a unit name: those start with a letter
  let otherPicked = $state(false);
  const other = $derived(otherPicked || !isStandardUnit(cal.length.unit));
  let otherText = $state('');
  const storedOther = $derived(isStandardUnit(cal.length.unit) ? '' : cal.length.unit);
  $effect(() => {
    otherText = storedOther;
  });
  let otherBad = $state(false);
  // A unit change from elsewhere (undo, redo, a committed name) ends a pending Other choice.
  let lastUnit = untrack(() => cal.length.unit);
  $effect(() => {
    const u = cal.length.unit;
    if (u !== lastUnit) {
      lastUnit = u;
      otherPicked = false;
      otherBad = false;
    }
  });
  /** The stored unit cannot be used (only possible from an imported file). */
  const badUnit = $derived(cleanUnit(cal.length.unit) !== cal.length.unit);

  function commitLength() {
    const v = Number.parseFloat(text.replace(',', '.'));
    if (Number.isFinite(v) && v > 0 && v < 1e6) {
      if (v !== cal.length.value) onchange({ ...cal, length: { ...cal.length, value: v } });
    }
    text = String(cal.length.value); // put back a value that was not a length
  }
  function setUnit(u: string) {
    if (u !== cal.length.unit) onchange({ ...cal, length: { ...cal.length, unit: u } });
  }
  function pickUnit(u: string) {
    otherBad = false;
    if (u === OTHER) {
      // Wait for a name; until then the old unit stays in force. Focus stays on the list, which
      // a keyboard user may be stepping through with the arrow keys.
      otherPicked = true;
      otherText = storedOther;
      return;
    }
    otherPicked = false;
    setUnit(u);
  }
  function commitOther() {
    const u = cleanUnit(otherText);
    otherBad = u === null && otherText.trim() !== '';
    if (u === null) {
      if (!otherBad) otherText = storedOther; // an emptied box goes back to the unit in force
      return;
    }
    otherText = u;
    // A standard name typed here is the standard unit.
    if (isStandardUnit(u)) otherPicked = false;
    setUnit(u);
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
      <select id="s-unit" class="num" value={other ? OTHER : cal.length.unit} onchange={(e) => pickUnit(e.currentTarget.value)}>
        {#each STANDARD_UNITS as u}<option value={u}>{u}</option>{/each}
        <option value={OTHER}>{t('scale.other')}</option>
      </select>
    </div>
  </div>

  {#if other}
    <div class="field">
      <label class="lab" for="s-other">{t('scale.otherName')}</label>
      <input
        id="s-other"
        class="num"
        autocomplete="off"
        maxlength={MAX_UNIT_LENGTH}
        placeholder={t('scale.otherPlaceholder')}
        aria-invalid={otherBad}
        aria-describedby="s-other-help"
        bind:value={otherText}
        onchange={commitOther}
      />
      <span id="s-other-help" class="help" class:bad={otherBad}>{otherBad ? t('scale.otherBad') : t('scale.otherHelp')}</span>
    </div>
  {/if}

  <!-- Not a live region: it changes on every pointer move while an end is dragged. -->
  <p class="readout">
    {#if other && isStandardUnit(cal.length.unit)}{t('scale.otherWaiting', { unit: cal.length.unit })}{:else if badUnit}{t('scale.badUnit')}{:else if !okLength}{t('scale.badLength')}{:else if ppu === null}{t('scale.tooShort')}{:else if !set}{t('scale.notSet')}{:else}{t('scale.readout', { s: String(Number(ppu.toPrecision(4))), unit: cal.length.unit })}{/if}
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
  .help { font-size: 0.8125rem; color: var(--muted); line-height: 1.35; }
  .help.bad { color: var(--danger-ink); font-weight: 600; }
  .readout { margin: 0; font-size: 0.875rem; color: var(--ink-2); }
  .note {
    display: flex; gap: 10px; padding: 8px 12px; border-radius: 10px; background: var(--info-bg); border: 1px solid var(--info-line);
    font-size: 0.875rem; line-height: 1.4; color: var(--ink);
  }
  .note svg { flex: none; margin-top: 1px; color: var(--brand); }
</style>

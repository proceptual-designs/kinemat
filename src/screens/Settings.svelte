<script lang="ts">
  /**
   * Settings (FR-SET-02 and more), kept on this device: appearance, whether the autotracker is
   * shown, and which video decoder to ask for.
   */
  import { ROUNDINGS, type Notation, type Rounding } from '../lib/analysis/format';
  import {
    hiddenHints,
    showAllHints,
    storedDecoder,
    storedNotation,
    storedRounding,
    storedShowAutotrack,
    storedTextSize,
    storeDecoder,
    storeNotation,
    storeRounding,
    storeShowAutotrack,
    storeTextSize,
    type DecoderChoice,
    type TextSize,
  } from '../lib/app/settings';
  import { t, type StringKey } from '../lib/i18n';
  import { routeHref } from '../lib/ui/route';
  import { setStoredTheme, storedTheme, type Theme } from '../lib/ui/theme';

  let theme = $state<Theme | 'system'>(storedTheme() ?? 'system');
  let autotrack = $state(storedShowAutotrack());
  let decoder = $state<DecoderChoice>(storedDecoder());
  let hintsHidden = $state(hiddenHints().length);
  let textSize = $state<TextSize>(storedTextSize());
  let rounding = $state<Rounding>(storedRounding());
  let notation = $state<Notation>(storedNotation());
  const sizes: { value: TextSize; label: StringKey }[] = [
    { value: 'standard', label: 'options.textStandard' },
    { value: 'large', label: 'options.textLarge' },
    { value: 'larger', label: 'options.textLarger' },
  ];
  const roundingLabel = (r: Rounding) =>
    r === 'auto' ? t('options.roundAuto') : r.startsWith('dp') ? t('options.roundDp', { n: r.slice(2) }) : t('options.roundSf', { n: r.slice(2) });
  let hintsBack = $state(false);

  const themes: { value: Theme | 'system'; label: StringKey; note?: StringKey }[] = [
    { value: 'system', label: 'options.system', note: 'options.systemNote' },
    { value: 'light', label: 'options.light' },
    { value: 'dark', label: 'options.dark' },
    { value: 'contrast', label: 'options.contrast' },
  ];
  const decoders: { value: DecoderChoice; label: StringKey; note: StringKey }[] = [
    { value: 'default', label: 'options.decoderDefault', note: 'options.decoderDefaultNote' },
    { value: 'software', label: 'options.decoderSoftware', note: 'options.decoderSoftwareNote' },
    { value: 'hardware', label: 'options.decoderHardware', note: 'options.decoderHardwareNote' },
  ];
</script>

<div class="page">
  <header>
    <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </a>
    <h1>{t('options.title')}</h1>
  </header>

  <main>
    <p class="muted">{t('options.note')}</p>

    <fieldset>
      <legend>{t('options.appearance')}</legend>
      {#each themes as o (o.value)}
        <label class="choice">
          <input type="radio" name="theme" value={o.value} bind:group={theme} onchange={() => setStoredTheme(o.value === 'system' ? null : o.value)} />
          <span class="grow">{t(o.label)}{#if o.note}<span class="note"> · {t(o.note)}</span>{/if}</span>
        </label>
      {/each}
    </fieldset>

    <fieldset>
      <legend>{t('options.textSize')}</legend>
      {#each sizes as o (o.value)}
        <label class="choice">
          <input type="radio" name="text-size" value={o.value} bind:group={textSize} onchange={() => storeTextSize(o.value)} />
          <span class="grow">{t(o.label)}</span>
        </label>
      {/each}
    </fieldset>

    <fieldset>
      <legend>{t('options.table')}</legend>
      <label class="field" for="opt-rounding">{t('options.rounding')}</label>
      <select id="opt-rounding" class="pick" bind:value={rounding} onchange={() => storeRounding(rounding)}>
        {#each ROUNDINGS as r (r)}<option value={r}>{roundingLabel(r)}</option>{/each}
      </select>
      <p class="muted">{t('options.roundingNote')}</p>
    </fieldset>

    <fieldset>
      <legend>{t('options.notation')}</legend>
      {#each [{ value: 'class', label: 'options.notationClass', note: 'options.notationClassNote' }, { value: 'e', label: 'options.notationE', note: 'options.notationENote' }] as const as o (o.value)}
        <label class="choice">
          <input type="radio" name="notation" value={o.value} bind:group={notation} onchange={() => storeNotation(o.value)} />
          <span class="grow">{t(o.label)}<span class="note"> · {t(o.note)}</span></span>
        </label>
      {/each}
      <p class="muted">{t('options.notationExport')}</p>
    </fieldset>

    <fieldset>
      <legend>{t('options.decoder')}</legend>
      <p class="muted">{t('options.decoderNote')}</p>
      {#each decoders as o (o.value)}
        <label class="choice">
          <input type="radio" name="decoder" value={o.value} bind:group={decoder} onchange={() => storeDecoder(o.value)} />
          <span class="grow">{t(o.label)}<span class="note"> · {t(o.note)}</span></span>
        </label>
      {/each}
    </fieldset>

    <fieldset>
      <legend>{t('options.hints')}</legend>
      <p class="muted">{t('options.hintsNote')}</p>
      <button type="button" class="btn-2" aria-disabled={hintsHidden === 0} onclick={() => {
        if (!hintsHidden) return;
        showAllHints();
        hintsHidden = 0;
        hintsBack = true;
      }}>{t('options.hintsShow')}</button>
      <p class="muted" role="status">{hintsBack ? t('options.hintsShown') : ''}</p>
    </fieldset>

    <fieldset>
      <legend>{t('options.trackStep')}</legend>
      <label class="choice">
        <input type="checkbox" bind:checked={autotrack} onchange={() => storeShowAutotrack(autotrack)} />
        <span class="grow">{t('options.autotrack')}<span class="note"> · {t('options.autotrackNote')}</span></span>
      </label>
    </fieldset>
  </main>
</div>

<style>
  .page { display: flex; flex-direction: column; min-height: 100dvh; max-width: 760px; margin: 0 auto; background: var(--page); }
  header { display: flex; align-items: center; gap: 4px; height: 56px; padding: 0 4px; background: var(--bar); color: var(--on-bar); }
  h1 { margin: 0; font-size: 1.125rem; font-weight: 600; }
  main { padding: 16px; display: flex; flex-direction: column; gap: 16px; font-size: 0.9375rem; line-height: 1.45; color: var(--ink); }
  p { margin: 0; }
  .muted { color: var(--muted); font-size: 0.875rem; }
  fieldset { min-width: 0; margin: 0; padding: 10px 0 0; border: 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px; }
  legend { padding: 0; font-size: 1rem; font-weight: 600; margin-bottom: 4px; }
  .choice { display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding: 4px 0; cursor: pointer; }
  .choice input { width: 22px; height: 22px; margin: 0; flex: none; accent-color: var(--brand); }
  .grow { flex: 1; }
  .note { color: var(--muted); }
  .btn-2[aria-disabled='true'] { opacity: 0.5; }
  .field { font-weight: 600; font-size: 0.875rem; color: var(--ink-2); }
  .pick { width: 100%; max-width: 100%; min-height: var(--tap); border: 1px solid var(--line-strong); border-radius: 10px; padding: 0 10px; font-size: 1rem; background: var(--surface); color: var(--ink); }
</style>

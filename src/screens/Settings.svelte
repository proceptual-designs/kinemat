<script lang="ts">
  /**
   * Settings (FR-SET-02 and more), kept on this device: appearance, whether the autotracker is
   * shown, and which video decoder to ask for.
   */
  import { hiddenHints, showAllHints, storedDecoder, storedShowAutotrack, storeDecoder, storeShowAutotrack, type DecoderChoice } from '../lib/app/settings';
  import { t, type StringKey } from '../lib/i18n';
  import { routeHref } from '../lib/ui/route';
  import { setStoredTheme, storedTheme, type Theme } from '../lib/ui/theme';

  let theme = $state<Theme | 'system'>(storedTheme() ?? 'system');
  let autotrack = $state(storedShowAutotrack());
  let decoder = $state<DecoderChoice>(storedDecoder());
  let hintsHidden = $state(hiddenHints().length);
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
  h1 { margin: 0; font-size: 18px; font-weight: 600; }
  main { padding: 16px; display: flex; flex-direction: column; gap: 16px; font-size: 15px; line-height: 1.45; color: var(--ink); }
  p { margin: 0; }
  .muted { color: var(--muted); font-size: 14px; }
  fieldset { margin: 0; padding: 10px 0 0; border: 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px; }
  legend { padding: 0; font-size: 16px; font-weight: 600; margin-bottom: 4px; }
  .choice { display: flex; align-items: center; gap: 12px; min-height: var(--tap); padding: 4px 0; cursor: pointer; }
  .choice input { width: 22px; height: 22px; margin: 0; flex: none; accent-color: var(--brand); }
  .grow { flex: 1; }
  .note { color: var(--muted); }
  .btn-2[aria-disabled='true'] { opacity: 0.5; }
</style>

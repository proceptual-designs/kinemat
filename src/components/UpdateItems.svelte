<script lang="ts">
  /** Menu items shared by the Kinemat menu and the offline chip: check for updates (with its
   *  result), and install, where the browser allows it (FR-SET-04, FR-SET-05). */
  import type { CheckResult } from '../lib/app/manualCheck';
  import { install, promptInstall } from '../lib/app/install.svelte';
  import { checkNow, pwa } from '../lib/app/pwa.svelte';
  import { t } from '../lib/i18n';

  let { onclose }: { onclose: () => void } = $props();

  const CHECK_TEXT: Record<CheckResult, Parameters<typeof t>[0]> = {
    current: 'update.current',
    ready: 'update.found',
    downloading: 'update.downloading',
    offline: 'update.offline',
    failed: 'update.failed',
    unavailable: 'update.unavailable',
  };
</script>

<button type="button" class="mi" disabled={pwa.checking} onclick={() => void checkNow()}>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" /></svg>
  <span class="grow">{t('update.check')}</span>
</button>
<p class="status" role="status" aria-live="polite">{pwa.checking ? t('update.checking') : pwa.checked ? t(CHECK_TEXT[pwa.checked]) : ''}</p>
{#if install.canInstall}
  <button
    type="button"
    class="mi"
    onclick={() => {
      onclose();
      void promptInstall();
    }}
  >
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
    <span class="grow"><span class="block">{t('install.link')}</span><span class="note">{t('install.note')}</span></span>
  </button>
{/if}

<style>
  .mi {
    display: flex; align-items: center; gap: 14px; width: 100%; min-height: 52px; padding: 0 4px;
    border: 0; background: transparent; font-size: 1rem; color: var(--ink); text-align: left; cursor: pointer;
  }
  .mi:disabled { color: var(--muted); cursor: default; }
  .grow { flex: 1; }
  .block { display: block; }
  .note { display: block; font-size: 0.8125rem; color: var(--muted); }
  .status { margin: -6px 0 0 40px; font-size: 0.875rem; color: var(--muted); line-height: 1.4; }
  .status:empty { display: none; }
</style>

<script lang="ts">
  /** The Kinemat menu (Settings, About, Help, feedback by email, check for updates, install), reachable from the top
   *  bar of every screen. On Home the button also shows the app's name; elsewhere it is a
   *  hamburger in the centre of the bar. Opening Settings or About from a project leaves the
   *  project (it is autosaved). */
  import AppIcon from './AppIcon.svelte';
  import Sheet from './Sheet.svelte';
  import UpdateItems from './UpdateItems.svelte';
  import { feedbackMail } from '../lib/app/feedback';
  import { FEEDBACK_EMAIL, HELP_URL } from '../lib/app/links';
  import { APP_BETA, APP_VERSION, pwa } from '../lib/app/pwa.svelte';
  import { t } from '../lib/i18n';
  import { routeHref } from '../lib/ui/route';

  let { named = false }: { /** Show "Kinemat" beside the icon (Home). */ named?: boolean } = $props();

  let open = $state(false);
  let button: HTMLElement | undefined = $state();

  const feedback = feedbackMail(APP_VERSION, APP_BETA, navigator.userAgent);

  /** Open with a fresh start: no update-check message left from last time. */
  function show() {
    if (!pwa.checking) pwa.checked = null;
    open = true;
  }
</script>

<button bind:this={button} type="button" class="appmenu" class:named aria-label={t('menu.app')} aria-haspopup="dialog" onclick={show}>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
  {#if named}<span>{t('app.name')}</span>{/if}
</button>

<Sheet {open} onclose={() => (open = false)} label={t('menu.app')} anchor={button}>
  <h2 class="sheet-title"><AppIcon size={28} /> {t('app.name')}</h2>
  {#if !named}
    <!-- Home is where the named button lives, so the link is only on the other screens. -->
    <a class="mi" href={routeHref({ name: 'home' })} onclick={() => (open = false)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" /></svg>
      <span class="grow">{t('menu.projects')}</span>
    </a>
  {/if}
  <a class="mi" href={routeHref({ name: 'settings' })} onclick={() => (open = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
    <span class="grow">{t('menu.settings')}</span>
  </a>
  <a class="mi" href={routeHref({ name: 'about' })} onclick={() => (open = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></svg>
    <span class="grow">{t('menu.about')}</span>
  </a>
  <a class="mi" href={HELP_URL} target="_blank" rel="noopener noreferrer" onclick={() => (open = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z" /></svg>
    <span class="grow">{t('menu.help')}</span>
  </a>
  <a class="mi" href={feedback} onclick={() => (open = false)}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.5 6.5l8.5 6.5 8.5-6.5" /></svg>
    <!-- The address shows too: a device with no mail app (a school Chromebook) opens nothing. -->
    <span class="grow">{t('menu.feedback')} <span class="sub">{FEEDBACK_EMAIL}</span></span>
  </a>
  <UpdateItems onclose={() => (open = false)} />
  <button type="button" class="btn-2" data-sheet-close onclick={() => (open = false)}>{t('menu.close')}</button>
</Sheet>

<style>
  .appmenu {
    display: flex; align-items: center; justify-content: center; gap: 10px; min-height: var(--tap); min-width: var(--tap); padding: 0;
    border: 0; border-radius: 10px; background: transparent; color: inherit; font: inherit; cursor: pointer; white-space: nowrap;
  }
  .appmenu.named { margin-left: -8px; padding: 0 8px; font-size: 1.1875rem; font-weight: 700; }
  .appmenu:hover { background: rgba(255, 255, 255, 0.1); }
  .sheet-title { margin: 0; font-size: 1.125rem; color: var(--ink); display: flex; align-items: center; gap: 10px; }
  .mi {
    display: flex; align-items: center; gap: 14px; width: 100%; min-height: 52px; padding: 0 4px;
    border: 0; background: transparent; font-size: 1rem; color: var(--ink); text-align: left; text-decoration: none;
  }
  .grow { flex: 1; }
  .sub { display: block; font-size: 0.875rem; color: var(--muted); overflow-wrap: anywhere; }
</style>

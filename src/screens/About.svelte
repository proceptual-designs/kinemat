<script lang="ts">
  /** About Kinemat: who made it, the licence, privacy, disclaimers and third-party notices. */
  import AppMenu from '../components/AppMenu.svelte';
  import AppIcon from '../components/AppIcon.svelte';
  import { APP_BETA, APP_VERSION } from '../lib/app/pwa.svelte';
  import { feedbackMail } from '../lib/app/feedback';
  import { FEEDBACK_EMAIL, HELP_URL, ISSUES_URL, NOT_URL, RELEASE_URL, ROADMAP_URL, SOURCE_URL, TRACKER_URL } from '../lib/app/links';
  import { t } from '../lib/i18n';
  import { routeHref } from '../lib/ui/route';

  /** The open-source libraries bundled into this build (written at build time; precached). */
  let libraries = $state<{ name: string; version: string; licence: string }[]>([]);
  $effect(() => {
    fetch('third-party.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: unknown) => {
        if (Array.isArray(list)) libraries = list as typeof libraries;
      })
      .catch(() => undefined); // the list is a nicety; the licences link below still works
  });
</script>

<div class="page">
  <header class="topbar">
    <div class="topbar-start">
      <a class="icon-btn" href={routeHref({ name: 'home' })} aria-label={t('app.backToProjects')}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </a>
      <h1>{t('about.title')}</h1>
    </div>
    <AppMenu />
    <div class="topbar-end"></div>
  </header>

  <main>
    <div class="hero">
      <AppIcon size={64} />
      <div>
        <p class="name">{t('app.name')}</p>
        <p class="muted">{t('update.version', { v: APP_VERSION })}</p>
      </div>
    </div>
    {#if APP_BETA}
      <section class="beta" aria-labelledby="h-beta">
        <h2 id="h-beta">{t('about.betaTitle')}</h2>
        <p>{t('about.beta')} <a href={RELEASE_URL} target="_blank" rel="noopener noreferrer">{t('about.betaLink')}</a></p>
      </section>
    {/if}
    <p>{t('about.what')}</p>
    <p>{t('about.made')}</p>
    <p>{t('about.inspired')} <a href={TRACKER_URL} target="_blank" rel="noopener noreferrer">{t('about.trackerLink')}</a></p>
    <p><a href={HELP_URL} target="_blank" rel="noopener noreferrer">{t('menu.help')}</a></p>
    <p>{t('about.feedback')} <a href={feedbackMail(APP_VERSION, APP_BETA, navigator.userAgent)}>{FEEDBACK_EMAIL}</a></p>
    <p><a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">{t('about.issues')}</a></p>

    <section aria-labelledby="h-scope">
      <h2 id="h-scope">{t('about.scopeTitle')}</h2>
      <p>{t('about.does')}</p>
      <p>{t('about.doesNot')}</p>
      <p><a href={NOT_URL} target="_blank" rel="noopener noreferrer">{t('about.notLink')}</a> · <a href={ROADMAP_URL} target="_blank" rel="noopener noreferrer">{t('about.roadmapLink')}</a></p>
    </section>

    <section aria-labelledby="h-privacy">
      <h2 id="h-privacy">{t('about.privacyTitle')}</h2>
      <p>{t('about.privacy1')}</p>
      <p>{t('about.privacy2')}</p>
    </section>

    <section aria-labelledby="h-licence">
      <h2 id="h-licence">{t('about.licenceTitle')}</h2>
      <p>{t('about.licence')}</p>
      <p>{t('about.samplesLicence')}</p>
      <p><a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t('about.source')}</a></p>
    </section>

    <section aria-labelledby="h-disclaimer">
      <h2 id="h-disclaimer">{t('about.disclaimerTitle')}</h2>
      <p>{t('about.disclaimer1')}</p>
      <p>{t('about.disclaimer2')}</p>
      <p>{t('about.disclaimer3')}</p>
    </section>

    <section aria-labelledby="h-third">
      <h2 id="h-third">{t('about.thirdTitle')}</h2>
      <p>{t('about.third')}</p>
      {#if libraries.length}
        <ul class="libs">
          {#each libraries as lib (`${lib.name}@${lib.version}`)}
            <li><span class="lib">{lib.name}</span> <span class="muted">{lib.version} · {lib.licence}</span></li>
          {/each}
        </ul>
      {/if}
      <p><a href="third-party-licences.txt" target="_blank" rel="noopener">{t('about.thirdLink')}</a></p>
    </section>
  </main>
</div>

<style>
  .page { display: flex; flex-direction: column; min-height: 100dvh; max-width: 760px; margin: 0 auto; background: var(--page); }
  main { padding: 16px; display: flex; flex-direction: column; gap: 10px; font-size: 0.9375rem; line-height: 1.5; color: var(--ink); }
  p { margin: 0; }
  .hero { display: flex; align-items: center; gap: 14px; }
  .name { font-size: 1.375rem; font-weight: 700; }
  .muted { color: var(--muted); font-size: 0.875rem; font-variant-numeric: tabular-nums; }
  section { display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid var(--line); }
  h2 { margin: 0; font-size: 1rem; }
  main a { color: var(--brand); }
  .beta { padding: 12px; border: 1px solid var(--warn-line); border-radius: 12px; background: var(--warn-bg); color: var(--warn-ink); }
  .libs { margin: 0; padding: 0 0 0 18px; display: flex; flex-direction: column; gap: 2px; }
  .lib { font-weight: 600; }
</style>

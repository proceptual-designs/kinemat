<script lang="ts">
  import { relativeTime, t } from '../lib/i18n';
  import { markCount, type ProjectRecord } from '../lib/storage/rules';
  import { routeHref } from '../lib/ui/route';

  let { record, now, onmenu }: { record: ProjectRecord; now: number; onmenu: (r: ProjectRecord, button: HTMLElement) => void } = $props();

  let thumbUrl = $state<string | null>(null);
  $effect(() => {
    const blob = record.thumbnail;
    if (!blob) {
      thumbUrl = null;
      return;
    }
    const url = URL.createObjectURL(blob);
    thumbUrl = url;
    return () => URL.revokeObjectURL(url);
  });

  const marks = $derived(markCount(record.project));
  const meta = $derived(
    `${t('home.edited', { when: relativeTime(Date.parse(record.project.modified), now) })} · ${
      marks ? t('home.marks', { count: marks }) : t('home.noMarks')
    }`,
  );
</script>

<div class="card">
  <a class="open" href={routeHref({ name: 'project', id: record.project.id })}>
    <span class="thumb">
      {#if thumbUrl}<img src={thumbUrl} alt="" width="88" height="50" />{/if}
    </span>
    <span class="text">
      <span class="name">{record.project.name}</span>
      <span class="meta">{meta}</span>
    </span>
  </a>
  <button
    type="button"
    class="icon-btn menu"
    aria-label={t('home.optionsFor', { name: record.project.name })}
    aria-haspopup="dialog"
    onclick={(e) => onmenu(record, e.currentTarget)}
  >
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"
      ><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg
    >
  </button>
</div>

<style>
  .card {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 4px 8px 8px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    min-height: 72px;
  }
  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    text-decoration: none;
    color: var(--ink);
    border-radius: 8px;
  }
  .thumb {
    width: 88px;
    height: 50px;
    flex: none;
    border-radius: 8px;
    background: var(--video-bg);
    overflow: hidden;
  }
  img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .name { font-size: 1rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { font-size: 0.8125rem; color: var(--muted); }
  .menu { color: var(--ink-2); }
</style>

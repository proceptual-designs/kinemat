<script lang="ts">
  import { formatBytes, t } from '../lib/i18n';
  import { NEARLY_FULL, type StorageInfo } from '../lib/storage/persist';

  let { info }: { info: StorageInfo | null } = $props();
  const fraction = $derived(info ? Math.min(1, info.used / info.quota) : 0);
  const full = $derived(fraction >= NEARLY_FULL);
</script>

<section class="meter-card" aria-labelledby="storage-title">
  <div class="row">
    <span id="storage-title" class="title">{t('storage.title')}</span>
    {#if info}<span class:warn={full}>{t('storage.used', { used: formatBytes(info.used), total: formatBytes(info.quota) })}</span>{/if}
  </div>
  {#if info}
    <div
      class="bar"
      role="meter"
      aria-labelledby="storage-title"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round(fraction * 100)}
    >
      <div class="fill" class:warn={full} style:width={`${Math.max(1, fraction * 100)}%`}></div>
    </div>
    <div class="note">{full ? t('storage.nearlyFull') : t('storage.note')}</div>
  {:else}
    <div class="note">{t('storage.unknown')}</div>
  {/if}
</section>

<style>
  .meter-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--line);
    font-size: 0.8125rem;
  }
  .row { display: flex; justify-content: space-between; color: var(--muted); }
  .title { font-weight: 600; color: var(--ink); }
  .warn { color: var(--danger-ink); }
  .bar { height: 8px; border-radius: 4px; background: var(--surface-2); overflow: hidden; }
  .fill { height: 8px; border-radius: 4px; background: var(--brand); }
  .fill.warn { background: var(--danger); }
  .note { color: var(--muted); }
</style>

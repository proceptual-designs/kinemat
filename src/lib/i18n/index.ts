import { enAU, type StringKey } from './en-AU';

export type { StringKey };

/** Look up a UI string and fill its {placeholders}. Unknown placeholders are left as they are. */
export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  return enAU[key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

/** "2 hours ago", "yesterday", "3 days ago". `now` and `then` are epoch milliseconds. */
export function relativeTime(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 2) return t('time.justNow');
  if (minutes < 60) return t('time.minutes', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('time.hours', { n: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return t('time.yesterday');
  return t('time.days', { n: days });
}

/** Bytes as "362 MB" or "2.0 GB" (decimal units, as storage is usually shown). */
export function formatBytes(bytes: number): string {
  if (bytes < 1e6) return `${Math.max(0, Math.round(bytes / 1e3))} kB`;
  if (bytes < 1e9) return `${Math.round(bytes / 1e6)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

import { describe, expect, it } from 'vitest';
import { formatBytes, relativeTime, t } from './index';

describe('t', () => {
  it('fills placeholders', () => {
    expect(t('home.optionsFor', { name: 'Ball toss' })).toBe('Options for Ball toss');
  });
  it('leaves unknown placeholders alone', () => {
    expect(t('home.optionsFor')).toBe('Options for {name}');
  });
});

describe('relativeTime', () => {
  const now = Date.UTC(2026, 10, 28, 12);
  it('reads naturally', () => {
    expect(relativeTime(now - 30_000, now)).toBe('just now');
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(relativeTime(now - 2 * 3_600_000, now)).toBe('2 hours ago');
    expect(relativeTime(now - 26 * 3_600_000, now)).toBe('yesterday');
    expect(relativeTime(now - 3 * 86_400_000, now)).toBe('3 days ago');
  });
});

describe('formatBytes', () => {
  it('uses kB, MB and GB', () => {
    expect(formatBytes(24_000)).toBe('24 kB');
    expect(formatBytes(362_000_000)).toBe('362 MB');
    expect(formatBytes(2_000_000_000)).toBe('2.0 GB');
  });
});

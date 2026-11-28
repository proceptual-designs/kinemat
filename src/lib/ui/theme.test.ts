import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BAR_COLOUR, systemTheme } from './theme';

describe('systemTheme', () => {
  const media = (on: string[]) => (q: string) => on.includes(q);
  it('follows the device', () => {
    expect(systemTheme(media([]))).toBe('light');
    expect(systemTheme(media(['(prefers-color-scheme: dark)']))).toBe('dark');
    expect(systemTheme(media(['(prefers-contrast: more)', '(prefers-color-scheme: dark)']))).toBe('contrast');
    expect(systemTheme(media(['(forced-colors: active)']))).toBe('contrast');
  });

  it('the pre-paint script (public/theme.js) uses the same key, themes and device settings', () => {
    const js = readFileSync(new URL('../../../public/theme.js', import.meta.url), 'utf8');
    const ts = readFileSync(new URL('./theme.ts', import.meta.url), 'utf8');
    for (const s of ["'kinemat.theme'", "'(prefers-contrast: more)'", "'(forced-colors: active)'", "'(prefers-color-scheme: dark)'", "'light'", "'dark'", "'contrast'"]) {
      expect(js, s).toContain(s);
      expect(ts, s).toContain(s);
    }
  });

  it('keeps the browser bar colour in step with the top bar tokens', () => {
    const css = readFileSync(new URL('../../app.css', import.meta.url), 'utf8');
    const bars = [...css.matchAll(/--bar:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1]!.toLowerCase());
    expect(bars).toEqual([BAR_COLOUR.light, BAR_COLOUR.dark, BAR_COLOUR.contrast]);
  });
});

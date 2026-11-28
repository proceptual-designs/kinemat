/**
 * WCAG 2.2 AA colour contrast for every theme (NFR-A11Y-01, AT-09): text pairs at 4.5:1, control
 * boundaries and focus rings at 3:1 (1.4.11). Reads the tokens straight from app.css, so a token
 * change that breaks contrast fails here.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../app.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block`);
  const body = css.slice(start, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]!] = m[2]!;
  return out;
}

const base = block(':root');
const themes: Record<string, Record<string, string>> = {
  light: base,
  dark: { ...base, ...block(":root[data-theme='dark']") },
  contrast: { ...base, ...block(":root[data-theme='contrast']") },
};

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
export function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** [foreground, background] token pairs used for text. */
const TEXT: [string, string][] = [
  ['ink', 'surface'], ['ink', 'page'], ['ink', 'surface-2'], ['ink', 'info-bg'],
  ['ink-2', 'surface'], ['ink-2', 'page'], ['ink-2', 'surface-2'],
  ['muted', 'surface'], ['muted', 'page'], ['muted', 'surface-2'],
  ['brand', 'surface'], ['brand', 'page'], ['brand', 'info-bg'],
  ['on-brand', 'brand'], ['on-bar', 'bar'], ['on-brand', 'danger'],
  ['danger-ink', 'surface'], ['danger-ink', 'page'],
  ['warn-ink', 'warn-bg'], ['approx-ink', 'approx-bg'],
  ['toast-ink', 'toast-bg'], ['toast-action', 'toast-bg'],
];
/** Pairs that must stand out as shapes: input and button borders, focus ring, selected state, gaps, fit line. */
const NON_TEXT: [string, string][] = [
  ['line-strong', 'surface'], ['line-strong', 'page'],
  // The focus ring sits 2 px outside a control, on the panel or, in the top bar, on the bar.
  ['accent', 'surface'], ['accent', 'page'], ['accent', 'bar'],
  ['brand', 'surface'], ['danger', 'surface'], ['fit', 'surface'],
  // Sample icons on their tinted tiles.
  ['tint-orange-ink', 'tint-orange-bg'], ['tint-green-ink', 'tint-green-bg'], ['tint-purple-ink', 'tint-purple-bg'],
];

describe.each(Object.entries(themes))('%s theme contrast', (_, tokens) => {
  it.each(TEXT)('text %s on %s is at least 4.5:1', (fg, bg) => {
    expect(tokens[fg], fg).toBeDefined();
    expect(tokens[bg], bg).toBeDefined();
    expect(ratio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT)('%s on %s is at least 3:1', (fg, bg) => {
    expect(ratio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(3);
  });
});

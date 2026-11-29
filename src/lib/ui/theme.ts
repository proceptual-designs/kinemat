/**
 * Theme (FR-SET-02): light, dark or high contrast. By default (System) the app follows the
 * device: "increase contrast" picks high contrast, otherwise dark or light, and it changes live
 * when the device setting changes. A choice made in Settings is stored and wins.
 */
export type Theme = 'light' | 'dark' | 'contrast';
const KEY = 'kinemat.theme';

/** The choice made this session (undefined: none), for when storage is blocked. */
let chosen: Theme | null | undefined;

export function storedTheme(): Theme | null {
  if (chosen !== undefined) return chosen;
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'contrast' ? v : null;
  } catch {
    return null;
  }
}

/** Store a choice from Settings (null: follow the device) and show it at once. */
export function setStoredTheme(theme: Theme | null): void {
  chosen = theme;
  try {
    if (theme) localStorage.setItem(KEY, theme);
    else localStorage.removeItem(KEY);
  } catch {
    // no storage: `chosen` keeps the choice until the page closes
  }
  refresh?.();
}

let refresh: (() => void) | null = null;

export function systemTheme(m: (q: string) => boolean = (q) => matchMedia(q).matches): Theme {
  if (m('(prefers-contrast: more)') || m('(forced-colors: active)')) return 'contrast';
  return m('(prefers-color-scheme: dark)') ? 'dark' : 'light';
}

/** The top bar's colour per theme, for the browser's own bar (meta theme-color). */
export const BAR_COLOUR: Record<Theme, string> = { light: '#0b3d5c', dark: '#13324a', contrast: '#002a44' };

export function applyTheme(root: HTMLElement = document.documentElement): void {
  const set = () => {
    const theme = storedTheme() ?? systemTheme();
    if (theme === 'light') delete root.dataset.theme;
    else root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOUR[theme]);
  };
  set();
  refresh = set;
  for (const q of ['(prefers-color-scheme: dark)', '(prefers-contrast: more)', '(forced-colors: active)']) {
    matchMedia(q).addEventListener('change', set);
  }
}

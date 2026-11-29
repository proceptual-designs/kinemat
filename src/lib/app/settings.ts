/**
 * Settings kept on this device (not in projects): whether the autotracker is shown, and which
 * video decoder to ask for. The theme is kept by src/lib/ui/theme.ts (public/theme.js reads it
 * before the first paint).
 */
import { asNotation, asRounding, type Notation, type Rounding } from '../analysis/format';
import type { DecoderChoice } from '../video/codecs';

export type { DecoderChoice };

const AUTOTRACK = 'kinemat.autotrack';
const DECODER = 'kinemat.decoder';

/** Choices made this session, for when storage is blocked: they then last until the page closes. */
const memory = new Map<string, string | null>();

function read(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // no storage: the in-memory copy above keeps the choice until the page closes
  }
}

const HINTS = 'kinemat.hintsHidden';
const TEXT = 'kinemat.textSize';
const ROUNDING = 'kinemat.rounding';

/** Text size (FR-SET-02): the root font size, which every size in the app follows (rem). */
export type TextSize = 'standard' | 'large' | 'larger';
export const TEXT_SCALE: Record<TextSize, string> = { standard: '100%', large: '112.5%', larger: '125%' };
export const parseTextSize = (v: string | null): TextSize => (v === 'large' || v === 'larger' ? v : 'standard');
export const storedTextSize = (): TextSize => parseTextSize(read(TEXT));
/** Store the text size and show it at once (public/theme.js applies it before the first paint). */
export function storeTextSize(s: TextSize): void {
  write(TEXT, s === 'standard' ? null : s);
  applyTextSize();
}
export function applyTextSize(root: HTMLElement = document.documentElement): void {
  const s = storedTextSize();
  if (s === 'standard') root.style.removeProperty('font-size');
  else root.style.setProperty('font-size', TEXT_SCALE[s]);
}

/** How the table rounds its values (FR-ANL-10). */
export const storedRounding = (): Rounding => asRounding(read(ROUNDING));
export const storeRounding = (r: Rounding): void => write(ROUNDING, r === 'auto' ? null : r);

const NOTATION = 'kinemat.notation';
/** How very large and small values are written on screen (exports always use 1.5e-7). */
export const storedNotation = (): Notation => asNotation(read(NOTATION));
export const storeNotation = (n: Notation): void => write(NOTATION, n === 'class' ? null : n);

/** Step hints put away (swiped or ×), by key; Settings brings them back. */
export function parseHiddenHints(v: string | null): string[] {
  try {
    const a: unknown = JSON.parse(v ?? '[]');
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export const hiddenHints = (): string[] => parseHiddenHints(read(HINTS));
export function hideHint(key: string): void {
  const now = hiddenHints();
  if (!now.includes(key)) write(HINTS, JSON.stringify([...now, key]));
}
export const showAllHints = (): void => write(HINTS, null);

/** The autotracker is shown unless it was turned off. */
export const parseShowAutotrack = (v: string | null): boolean => v !== 'off';
export const parseDecoder = (v: string | null): DecoderChoice => (v === 'software' || v === 'hardware' ? v : 'default');

export const storedShowAutotrack = (): boolean => parseShowAutotrack(read(AUTOTRACK));
export const storedDecoder = (): DecoderChoice => parseDecoder(read(DECODER));

/** Defaults are stored as no value, so a later change of default reaches everyone who kept it. */
export const storeShowAutotrack = (on: boolean): void => write(AUTOTRACK, on ? null : 'off');
export const storeDecoder = (d: DecoderChoice): void => write(DECODER, d === 'default' ? null : d);

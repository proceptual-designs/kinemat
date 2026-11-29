import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDecoder, parseHiddenHints, parseShowAutotrack, parseTextSize, TEXT_SCALE } from './settings';

describe('stored options', () => {
  it('shows the autotracker unless it was turned off', () => {
    expect(parseShowAutotrack(null)).toBe(true);
    expect(parseShowAutotrack('off')).toBe(false);
    expect(parseShowAutotrack('nonsense')).toBe(true);
  });
  it('reads the hints put away, ignoring anything damaged', () => {
    expect(parseHiddenHints(null)).toEqual([]);
    expect(parseHiddenHints('["scale","track"]')).toEqual(['scale', 'track']);
    expect(parseHiddenHints('["scale",3]')).toEqual(['scale']);
    expect(parseHiddenHints('{')).toEqual([]);
    expect(parseHiddenHints('{"a":1}')).toEqual([]);
  });
  it('reads the text size; anything unknown is standard', () => {
    expect(parseTextSize(null)).toBe('standard');
    expect(parseTextSize('large')).toBe('large');
    expect(parseTextSize('huge')).toBe('standard');
    // public/theme.js sets the same sizes before the first paint.
    const js = readFileSync('public/theme.js', 'utf8');
    for (const s of ['large', 'larger'] as const) expect(js).toContain(`${s}: '${TEXT_SCALE[s]}'`);
  });
  it('reads the decoder choice, with anything unknown as the default', () => {
    expect(parseDecoder(null)).toBe('default');
    expect(parseDecoder('software')).toBe('software');
    expect(parseDecoder('hardware')).toBe('hardware');
    expect(parseDecoder('gpu')).toBe('default');
  });
});

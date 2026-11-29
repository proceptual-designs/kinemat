import { describe, expect, it } from 'vitest';
import { parseDecoder, parseShowAutotrack } from './settings';

describe('stored options', () => {
  it('shows the autotracker unless it was turned off', () => {
    expect(parseShowAutotrack(null)).toBe(true);
    expect(parseShowAutotrack('off')).toBe(false);
    expect(parseShowAutotrack('nonsense')).toBe(true);
  });
  it('reads the decoder choice, with anything unknown as the default', () => {
    expect(parseDecoder(null)).toBe('default');
    expect(parseDecoder('software')).toBe('software');
    expect(parseDecoder('hardware')).toBe('hardware');
    expect(parseDecoder('gpu')).toBe('default');
  });
});

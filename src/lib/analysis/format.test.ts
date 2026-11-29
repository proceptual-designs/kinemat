import { describe, expect, it } from 'vitest';
import { asNotation, asRounding, formatValue } from './format';

describe('formatValue (FR-ANL-10)', () => {
  it('automatic: about three significant figures, at most six decimal places', () => {
    expect(formatValue(9.80665)).toBe('9.81');
    expect(formatValue(0.012345)).toBe('0.0123');
    expect(formatValue(1234.5)).toBe('1235');
    expect(formatValue(0)).toBe('0.000');
    expect(formatValue(-2.5)).toBe('−2.50');
    // Very small or large: in powers of ten, not 0.000000.
    expect(formatValue(1e-9)).toBe('1.00 × 10⁻⁹');
    expect(formatValue(-1.5e-7)).toBe('−1.50 × 10⁻⁷');
    expect(formatValue(2.5e10)).toBe('2.50 × 10¹⁰');
    expect(formatValue(0.00012345)).toBe('0.000123');
    // Judged after rounding: values that round alike are written alike.
    expect(formatValue(0.00009996)).toBe(formatValue(0.0001));
    // Fixed decimal places switch to powers of ten too, rather than show 0.00.
    expect(formatValue(1.5e-7, 'dp2')).toBe('1.50 × 10⁻⁷');
    expect(formatValue(1.5e9, 'dp1', 'e')).toBe('1.5e9');
  });
  it('a gap is a dash', () => {
    expect(formatValue(Number.NaN, 'dp2')).toBe('—');
  });
  it('decimal places', () => {
    expect(formatValue(9.80665, 'dp1')).toBe('9.8');
    expect(formatValue(9.80687, 'dp4')).toBe('9.8069');
    expect(formatValue(-0.001, 'dp2')).toBe('0.00');
    expect(formatValue(-1.25, 'dp2')).toBe('−1.25');
  });
  it('significant figures, including a carry to the next power of ten', () => {
    expect(formatValue(9.80665, 'sf3')).toBe('9.81');
    expect(formatValue(0.0123456, 'sf2')).toBe('0.012');
    expect(formatValue(1234.5, 'sf2')).toBe('1200');
    expect(formatValue(1234.5, 'sf5')).toBe('1234.5');
    expect(formatValue(9.996, 'sf3')).toBe('10.0');
    expect(formatValue(0.09996, 'sf3')).toBe('0.100');
    expect(formatValue(-0.5, 'sf2')).toBe('−0.50');
    expect(formatValue(0, 'sf3')).toBe('0.00');
    expect(formatValue(1.5e-7, 'sf2')).toBe('1.5 × 10⁻⁷');
    expect(formatValue(-1.23e9, 'sf3')).toBe('−1.23 × 10⁹');
    // Halves round the same way for either sign.
    expect(formatValue(125, 'sf2')).toBe('130');
    expect(formatValue(-125, 'sf2')).toBe('−130');
    expect(formatValue(-0.125, 'sf2')).toBe('−0.13');
    expect(formatValue(-12.5, 'sf2')).toBe('−13');
  });
  it('writes powers of ten as computers do when asked (1.5e−7), in any rounding', () => {
    expect(formatValue(1.5e-7, 'sf2', 'e')).toBe('1.5e−7');
    expect(formatValue(1.5e-7, 'auto', 'e')).toBe('1.50e−7');
    expect(formatValue(-2.5e10, 'auto', 'e')).toBe('−2.50e10');
    expect(formatValue(9.81, 'auto', 'e')).toBe('9.81');
    expect(asNotation('e')).toBe('e');
    expect(asNotation('x')).toBe('class');
  });
  it('reads a stored choice; anything unknown is automatic', () => {
    expect(asRounding('sf4')).toBe('sf4');
    expect(asRounding('dp9')).toBe('auto');
    expect(asRounding(null)).toBe('auto');
  });
});

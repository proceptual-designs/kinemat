import { describe, expect, it } from 'vitest';
import { codecName, rotationFromMatrix, uprightSize } from './codecs';

const ONE = 65536;

describe('codecName', () => {
  it('names common phone codecs plainly', () => {
    expect(codecName('avc1.64001f')).toBe('H.264');
    expect(codecName('hvc1.1.6.L93.B0')).toBe('HEVC (H.265)');
    expect(codecName('av01.0.04M.08')).toBe('AV1');
    expect(codecName('vp09.00.10.08')).toBe('VP9');
    expect(codecName('')).toBe('an unknown format');
  });
});

describe('rotationFromMatrix', () => {
  it('reads the four phone orientations', () => {
    expect(rotationFromMatrix([ONE, 0, 0, 0, ONE, 0, 0, 0, 0x40000000])).toBe(0);
    expect(rotationFromMatrix([0, ONE, 0, -ONE, 0, 0, 0, 0, 0x40000000])).toBe(90);
    expect(rotationFromMatrix([-ONE, 0, 0, 0, -ONE, 0, 0, 0, 0x40000000])).toBe(180);
    expect(rotationFromMatrix([0, -ONE, 0, ONE, 0, 0, 0, 0, 0x40000000])).toBe(270);
    expect(rotationFromMatrix(undefined)).toBe(0);
  });
  it('swaps width and height for portrait rotations', () => {
    expect(uprightSize(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
    expect(uprightSize(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
  });
});

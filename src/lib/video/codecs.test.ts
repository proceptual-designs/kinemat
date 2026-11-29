import { describe, expect, it } from 'vitest';
import { chooseDecoder, codecName, rotationFromMatrix, uprightSize } from './codecs';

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

describe('chooseDecoder', () => {
  const base: VideoDecoderConfig = { codec: 'avc1.64001f', codedWidth: 1920, codedHeight: 1080 };
  it('prefers the software decoder when the browser has one', async () => {
    const c = await chooseDecoder(base, async () => ({ supported: true }));
    expect(c).toEqual({ ...base, hardwareAcceleration: 'prefer-software' });
  });
  it('leaves videos larger than 1080p to the hardware decoder', async () => {
    const big = { ...base, codedWidth: 3840, codedHeight: 2160 };
    expect(await chooseDecoder(big, async () => ({ supported: true }))).toEqual(big);
  });
  it('follows the choice in Settings: software at any size, or hardware', async () => {
    const big = { ...base, codedWidth: 3840, codedHeight: 2160 };
    const yes = async () => ({ supported: true });
    expect(await chooseDecoder(big, yes, 'software')).toEqual({ ...big, hardwareAcceleration: 'prefer-software' });
    expect(await chooseDecoder(base, yes, 'hardware')).toEqual({ ...base, hardwareAcceleration: 'prefer-hardware' });
    // No hardware decoder for this video: whatever the browser offers.
    const noHw = async (x: VideoDecoderConfig) => ({ supported: x.hardwareAcceleration !== 'prefer-hardware' });
    expect(await chooseDecoder(base, noHw, 'hardware')).toEqual(base);
  });
  it('uses what the browser offers when it has no software decoder (HEVC on many phones)', async () => {
    const c = await chooseDecoder(base, async (x) => ({ supported: x.hardwareAcceleration !== 'prefer-software' }));
    expect(c).toEqual(base);
  });
  it('returns null when the video cannot be decoded, including when the check itself fails', async () => {
    expect(await chooseDecoder(base, async () => ({ supported: false }))).toBeNull();
    expect(await chooseDecoder(base, () => Promise.reject(new Error('no')))).toBeNull();
  });
});

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Sha256, sha256OfStream } from './sha256';

const enc = (s: string) => new TextEncoder().encode(s);
const hex = (data: Uint8Array) => new Sha256().update(data).digestHex();

describe('Sha256', () => {
  // Test vectors from FIPS 180-4 examples and NIST CAVP.
  it('matches the published vectors', () => {
    expect(hex(enc(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hex(enc('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hex(enc('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('gives the same answer however the input is split', () => {
    const data = new Uint8Array(10_007);
    for (let i = 0; i < data.length; i++) data[i] = (i * 31 + 7) & 0xff;
    const whole = createHash('sha256').update(data).digest('hex');
    for (const size of [1, 3, 63, 64, 65, 1000, 4096]) {
      const h = new Sha256();
      for (let i = 0; i < data.length; i += size) h.update(data.subarray(i, i + size));
      expect(h.digestHex()).toBe(whole);
    }
  });

  it('handles lengths around the padding boundary', () => {
    for (const n of [55, 56, 57, 63, 64, 65, 119, 120, 128]) {
      const data = new Uint8Array(n).fill(0x61);
      expect(hex(data)).toBe(createHash('sha256').update(data).digest('hex'));
    }
  });

  it('cannot be reused after digest', () => {
    const h = new Sha256();
    h.digestHex();
    expect(() => h.update(enc('x'))).toThrow();
  });
});

describe('sha256OfStream', () => {
  it('hashes a chunked stream and reports progress', async () => {
    const parts = [enc('ab'), enc('c')];
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        parts.forEach((p) => c.enqueue(p));
        c.close();
      },
    });
    const seen: number[] = [];
    const digest = await sha256OfStream(stream, (n) => seen.push(n));
    expect(digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(seen).toEqual([2, 3]);
  });
});

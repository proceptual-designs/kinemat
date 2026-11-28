import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { crc32, crc32Blob, entryBlob, readZip, safeName, writeZip, ZipError } from './zip';

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 0xff);
const text = async (b: Blob) => new TextDecoder().decode(await b.arrayBuffer());

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('is the same streamed', async () => {
    const data = bytes(300_000);
    expect(await crc32Blob(new Blob([data]))).toBe(crc32(data));
  });
});

describe('writeZip and readZip', () => {
  it('round-trip stored entries, and other ZIP tools can read them (DM-04)', async () => {
    const media = bytes(100_000);
    const zip = await writeZip([
      { name: 'project.json', data: new Blob(['{"a":1}']) },
      { name: 'media/clip.mp4', data: new Blob([media]) },
    ]);
    const entries = await readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(['project.json', 'media/clip.mp4']);
    expect(entries.every((e) => e.method === 0)).toBe(true);
    expect(await text(await entryBlob(entries[0]!))).toBe('{"a":1}');
    expect(new Uint8Array(await (await entryBlob(entries[1]!)).arrayBuffer())).toEqual(media);
    // Interoperability: fflate (and so any unzip tool) reads it and the CRCs check out.
    const other = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(other['media/clip.mp4']).toEqual(media);
  });

  it('reads DEFLATE entries made by another tool', async () => {
    const z = zipSync({ 'project.json': strToU8('{"hello":"world"}'.repeat(50)) }, { level: 9 });
    const entries = await readZip(new Blob([z]));
    expect(entries[0]!.method).toBe(8);
    expect(await text(await entryBlob(entries[0]!))).toBe('{"hello":"world"}'.repeat(50));
  });

  it('refuses a stored entry whose two sizes disagree (a small declared size hiding a huge read)', async () => {
    const zip = new Uint8Array(await (await writeZip([{ name: 'project.json', data: new Blob(['{"a":1}']) }])).arrayBuffer());
    // Central directory header: find its signature and enlarge the compressed size.
    const view = new DataView(zip.buffer);
    let cd = -1;
    for (let i = 0; i < zip.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) cd = i;
    view.setUint32(cd + 20, 7 + 1000, true);
    await expect(readZip(new Blob([zip]))).rejects.toBeInstanceOf(ZipError);
  });

  it('refuses unsafe names and non-ZIP files (NFR-SEC-03)', async () => {
    for (const bad of ['../x', '/etc/passwd', 'a/../../b', 'C:/x', 'a\\b', '', 'a//b']) expect(safeName(bad)).toBe(false);
    expect(safeName('media/clip one.mp4')).toBe(true);
    await expect(writeZip([{ name: '../evil', data: new Blob(['x']) }])).rejects.toThrow();
    const evil = zipSync({ '../evil.txt': strToU8('x') });
    await expect(readZip(new Blob([evil]))).rejects.toBeInstanceOf(ZipError);
    await expect(readZip(new Blob(['just text, not a zip']))).rejects.toBeInstanceOf(ZipError);
  });
});

/**
 * A minimal ZIP writer and reader for the `.kinemat` bundle (DM-04).
 *
 * Every entry is STORED (no compression): the video is already compressed, and storing lets the
 * bundle reference the video Blob instead of copying it, so a whole video is never held in memory
 * (hard rule 6). The CRC-32 is computed by streaming. ZIP64 is not written, so a bundle must stay
 * under 4 GB. Reading uses Blob slices the same way; small DEFLATE entries (a project re-zipped by
 * another tool) are inflated with fflate, loaded only when needed.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array, crc = 0): number {
  let c = ~crc >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
}

/** CRC-32 of a Blob, read in chunks. */
export async function crc32Blob(blob: Blob, onProgress?: (fraction: number) => void): Promise<number> {
  let crc = 0;
  let done = 0;
  const reader = blob.stream().getReader();
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    crc = crc32(value, crc);
    done += value.length;
    onProgress?.(blob.size ? done / blob.size : 1);
  }
  return crc;
}

export const MAX_ZIP_BYTES = 0xffffffff - 1;

export interface ZipInput {
  name: string;
  data: Blob;
  /** Precomputed CRC-32 (otherwise streamed from `data`). */
  crc?: number;
}

function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** Build a STORED ZIP as a Blob that references each entry's Blob (no copy of large data). */
export async function writeZip(entries: ZipInput[], now = new Date(), onProgress?: (fraction: number) => void): Promise<Blob> {
  const enc = new TextEncoder();
  const { time, date } = dosTime(now);
  const parts: BlobPart[] = [];
  const central: ArrayBuffer[] = [];
  let offset = 0;
  const total = entries.reduce((s, e) => s + e.data.size, 0) || 1;
  let hashed = 0;
  for (const e of entries) {
    if (!safeName(e.name)) throw new Error(`unsafe ZIP entry name: ${e.name}`);
    const name = enc.encode(e.name);
    const size = e.data.size;
    const crc =
      e.crc ??
      (await crc32Blob(e.data, (f) => onProgress?.((hashed + f * size) / total)));
    hashed += size;
    if (offset + 30 + name.length + size > MAX_ZIP_BYTES) throw new ZipTooLargeError('too large for a ZIP without ZIP64 (4 GB)');
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(local.buffer, name, e.data);
    const cd = new DataView(new ArrayBuffer(46 + name.length));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, size, true);
    cd.setUint32(24, size, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    new Uint8Array(cd.buffer).set(name, 46);
    central.push(cd.buffer);
    offset += 30 + name.length + size;
  }
  const cdSize = central.reduce((s, c) => s + c.byteLength, 0);
  // The whole file (entries, directory, end record) must stay under 4 GB for readers without ZIP64.
  if (offset + cdSize + 22 > MAX_ZIP_BYTES) throw new ZipTooLargeError('too large for a ZIP without ZIP64 (4 GB)');
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  onProgress?.(1);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

/** Names inside a bundle: plain relative paths, no traversal (NFR-SEC-03). */
export function safeName(name: string): boolean {
  if (!name || name.length > 255) return false;
  if (name.startsWith('/') || name.includes('\\') || /^[a-zA-Z]:/.test(name)) return false;
  return name.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..') && !/[\u0000-\u001f]/.test(name);
}

export interface ZipEntry {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  /** The entry's bytes as stored in the archive (a slice; nothing is read yet). */
  raw: Blob;
}

export class ZipError extends Error {}
/** The bundle would pass 4 GB, which needs ZIP64 (not written). */
export class ZipTooLargeError extends Error {}

/** Read a ZIP's directory from a Blob. Throws ZipError for anything not a plain, safe ZIP. */
export async function readZip(blob: Blob): Promise<ZipEntry[]> {
  const tailSize = Math.min(blob.size, 22 + 0xffff);
  const tail = new DataView(await blob.slice(blob.size - tailSize).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('not a ZIP file');
  const count = tail.getUint16(eocd + 10, true);
  const cdSize = tail.getUint32(eocd + 12, true);
  const cdOffset = tail.getUint32(eocd + 16, true);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError('ZIP64 is not supported');
  if (count > 64) throw new ZipError('too many files in the bundle');
  if (cdOffset + cdSize > blob.size) throw new ZipError('damaged ZIP directory');
  const cd = new DataView(await blob.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) throw new ZipError('damaged ZIP directory');
    const flags = cd.getUint16(p + 8, true);
    const method = cd.getUint16(p + 10, true);
    const crc = cd.getUint32(p + 16, true);
    const compressedSize = cd.getUint32(p + 20, true);
    const size = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    const localOffset = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (flags & 1) throw new ZipError('encrypted ZIP entries are not supported');
    if (name.endsWith('/')) continue; // folder entry
    if (!safeName(name)) throw new ZipError(`unsafe file name in the bundle: ${name}`);
    // A stored entry's sizes must agree, or a small declared size could hide a huge read.
    if (method === 0 && size !== compressedSize) throw new ZipError(`damaged ZIP entry: ${name}`);
    const local = new DataView(await blob.slice(localOffset, localOffset + 30).arrayBuffer());
    if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw new ZipError('damaged ZIP entry');
    const start = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    if (start + compressedSize > blob.size) throw new ZipError('damaged ZIP entry');
    out.push({ name, method, crc, compressedSize, size, raw: blob.slice(start, start + compressedSize) });
  }
  return out;
}

/** A small entry's bytes, checked against its CRC-32 (a damaged file is refused, not trusted). */
export async function entryBytes(e: ZipEntry, max: number): Promise<Uint8Array> {
  if (e.size > max || e.compressedSize > max) throw new ZipError(`${e.name} is too large`);
  const bytes = new Uint8Array(await (await entryBlob(e, max)).arrayBuffer());
  if (crc32(bytes) !== e.crc) throw new ZipError(`${e.name} is damaged (checksum)`);
  return bytes;
}

/** An entry's contents. STORED entries stay a Blob slice; small DEFLATE entries are inflated. */
export async function entryBlob(e: ZipEntry, maxInflated = 20 * 1024 * 1024): Promise<Blob> {
  if (e.method === 0) return e.raw;
  if (e.method === 8) {
    if (e.size > maxInflated || e.compressedSize > maxInflated) throw new ZipError(`${e.name} is compressed and too large to open`);
    const { inflateSync } = await import('fflate');
    const bytes = inflateSync(new Uint8Array(await e.raw.arrayBuffer()), { out: new Uint8Array(e.size) });
    return new Blob([bytes]);
  }
  throw new ZipError(`unsupported compression in ${e.name}`);
}

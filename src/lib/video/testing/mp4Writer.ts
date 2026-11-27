/**
 * Minimal, non-fragmented MP4 writer for tests (ISO/IEC 14496-12 box layout): one H.264 video
 * track, one chunk. Used to build fixtures for the demuxer and the end-to-end frame-accuracy
 * test. Not part of the app bundle.
 */

export interface WriterSample {
  data: Uint8Array;
  /** Decode and composition time, in timescale units. */
  dts: number;
  cts: number;
  duration: number;
  isSync: boolean;
}

export interface WriterOptions {
  width: number;
  height: number;
  timescale: number;
  /** avcC payload (AVCDecoderConfigurationRecord), as from VideoEncoder's decoderConfig.description. */
  avcC: Uint8Array;
  codecFourCC?: 'avc1';
  /** Put moov before mdat (fast start) instead of after it. */
  moovFirst?: boolean;
  /** Clockwise display rotation written into the track matrix. */
  rotation?: 0 | 90 | 180 | 270;
}

class Writer {
  private chunks: Uint8Array[] = [];
  private length = 0;
  u8(v: number) { return this.bytes(new Uint8Array([v & 0xff])); }
  u16(v: number) { return this.bytes(new Uint8Array([(v >>> 8) & 0xff, v & 0xff])); }
  u32(v: number) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); return this.bytes(b); }
  i32(v: number) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v | 0); return this.bytes(b); }
  zeros(n: number) { return this.bytes(new Uint8Array(n)); }
  str(s: string) { return this.bytes(new TextEncoder().encode(s)); }
  bytes(b: Uint8Array) { this.chunks.push(b); this.length += b.length; return this; }
  done(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const c of this.chunks) { out.set(c, at); at += c.length; }
    return out;
  }
}

function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const size = 8 + payload.reduce((n, p) => n + p.length, 0);
  const w = new Writer().u32(size).str(type);
  payload.forEach((p) => w.bytes(p));
  return w.done();
}
function fullBox(type: string, version: number, flags: number, ...payload: Uint8Array[]): Uint8Array {
  const head = new Writer().u8(version).u8(flags >> 16).u8(flags >> 8).u8(flags).done();
  return box(type, head, ...payload);
}

function matrix(rotation: 0 | 90 | 180 | 270): Uint8Array {
  const one = 0x10000;
  const [a, b, c, d] = { 0: [one, 0, 0, one], 90: [0, one, -one, 0], 180: [-one, 0, 0, -one], 270: [0, -one, one, 0] }[rotation];
  return new Writer().i32(a!).i32(b!).i32(0).i32(c!).i32(d!).i32(0).i32(0).i32(0).u32(0x40000000).done();
}

function runLength(values: number[]): Array<[count: number, value: number]> {
  const out: Array<[number, number]> = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && last[1] === v) last[0]++;
    else out.push([1, v]);
  }
  return out;
}

function moovBox(samples: WriterSample[], o: WriterOptions, chunkOffset: number): Uint8Array {
  const duration = samples.reduce((n, s) => n + s.duration, 0);
  const rot = o.rotation ?? 0;

  const mvhd = fullBox('mvhd', 0, 0, new Writer()
    .u32(0).u32(0).u32(o.timescale).u32(duration).u32(0x00010000).u16(0x0100).zeros(10)
    .bytes(matrix(0)).zeros(24).u32(2).done());
  const tkhd = fullBox('tkhd', 0, 3, new Writer()
    .u32(0).u32(0).u32(1).u32(0).u32(duration).zeros(8).u16(0).u16(0).u16(0).u16(0)
    .bytes(matrix(rot)).u32(o.width << 16).u32(o.height << 16).done());
  const mdhd = fullBox('mdhd', 0, 0, new Writer().u32(0).u32(0).u32(o.timescale).u32(duration).u16(0x55c4).u16(0).done());
  const hdlr = fullBox('hdlr', 0, 0, new Writer().u32(0).str('vide').zeros(12).str('VideoHandler').u8(0).done());
  const vmhd = fullBox('vmhd', 0, 1, new Writer().zeros(8).done());
  const dinf = box('dinf', fullBox('dref', 0, 0, new Writer().u32(1).done(), fullBox('url ', 0, 1)));

  const avc1 = box(o.codecFourCC ?? 'avc1', new Writer()
    .zeros(6).u16(1).zeros(16).u16(o.width).u16(o.height).u32(0x00480000).u32(0x00480000).u32(0).u16(1)
    .zeros(32).u16(0x0018).u16(0xffff).done(), box('avcC', o.avcC));
  const stsd = fullBox('stsd', 0, 0, new Writer().u32(1).done(), avc1);

  const stts = runLength(samples.map((s) => s.duration));
  const sttsBox = fullBox('stts', 0, 0, stts.reduce((w, [n, v]) => w.u32(n).u32(v), new Writer().u32(stts.length)).done());
  const ctts = runLength(samples.map((s) => s.cts - s.dts));
  const cttsBox = fullBox('ctts', 0, 0, ctts.reduce((w, [n, v]) => w.u32(n).u32(v), new Writer().u32(ctts.length)).done());
  const syncs = samples.map((s, i) => (s.isSync ? i + 1 : 0)).filter(Boolean);
  const stss = fullBox('stss', 0, 0, syncs.reduce((w, n) => w.u32(n), new Writer().u32(syncs.length)).done());
  const stsc = fullBox('stsc', 0, 0, new Writer().u32(1).u32(1).u32(samples.length).u32(1).done());
  const stsz = fullBox('stsz', 0, 0, samples.reduce((w, s) => w.u32(s.data.length), new Writer().u32(0).u32(samples.length)).done());
  const stco = fullBox('stco', 0, 0, new Writer().u32(1).u32(chunkOffset).done());

  const stbl = box('stbl', stsd, sttsBox, cttsBox, stss, stsc, stsz, stco);
  const trak = box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', vmhd, dinf, stbl)));
  return box('moov', mvhd, trak);
}

export function writeMp4(samples: WriterSample[], o: WriterOptions): Uint8Array {
  const ftyp = box('ftyp', new Writer().str('isom').u32(512).str('isom').str('iso2').str('avc1').str('mp41').done());
  const payload = new Writer();
  samples.forEach((s) => payload.bytes(s.data));
  const mdat = box('mdat', payload.done());

  let moov: Uint8Array;
  let parts: Uint8Array[];
  if (o.moovFirst) {
    const probe = moovBox(samples, o, 0);
    moov = moovBox(samples, o, ftyp.length + probe.length + 8);
    parts = [ftyp, moov, mdat];
  } else {
    moov = moovBox(samples, o, ftyp.length + 8);
    parts = [ftyp, mdat, moov];
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

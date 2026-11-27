import { describe, expect, it } from 'vitest';
import { buildFrameTable } from './frameTable';
import { DemuxError, demuxMp4, looksLikeMp4, type ReadRange } from './demux';
import { writeMp4 } from './testing/mp4Writer';

/** A minimal avcC record (profile 66, level 30, one SPS and one PPS of dummy bytes). */
const AVCC = new Uint8Array([1, 0x42, 0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0, 0x1e, 1, 0, 2, 0x68, 0xce]);

interface FakeSample {
  cts: number;
  dts: number;
  sync: boolean;
}

/** A plain (non-fragmented) MP4, moov at the end by default, as many phones write. */
function makeMp4(samples: FakeSample[], opts: { moovFirst?: boolean; rotation?: 0 | 90 | 180 | 270 } = {}): Uint8Array {
  return writeMp4(
    samples.map((s, i) => ({ data: new Uint8Array(10 + i).fill(i), dts: s.dts, cts: s.cts, duration: 1001, isSync: s.sync })),
    { width: 320, height: 240, timescale: 30_000, avcC: AVCC, ...opts },
  );
}

function reader(bytes: Uint8Array): { read: ReadRange; reads: Array<[number, number]> } {
  const reads: Array<[number, number]> = [];
  return {
    reads,
    read: async (start, end) => {
      reads.push([start, end]);
      return bytes.slice(start, end).buffer;
    },
  };
}

describe('demuxMp4', () => {
  const ipbb: FakeSample[] = [
    { cts: 0, dts: 0, sync: true },
    { cts: 3003, dts: 1001, sync: false },
    { cts: 1001, dts: 2002, sync: false },
    { cts: 2002, dts: 3003, sync: false },
    { cts: 4004, dts: 4004, sync: true },
  ];

  it('reads codec, size, description and the sample table', async () => {
    const bytes = makeMp4(ipbb);
    const { read } = reader(bytes);
    const v = await demuxMp4(read, bytes.length);
    expect(v.codec).toMatch(/^avc1\./);
    expect(v.codedWidth).toBe(320);
    expect(v.codedHeight).toBe(240);
    expect(v.rotation).toBe(0);
    expect(Array.from(v.description!)).toEqual(Array.from(AVCC));
    expect(v.samples.map((s) => s.isSync)).toEqual([true, false, false, false, true]);
    expect(v.samples.map((s) => s.size)).toEqual([10, 11, 12, 13, 14]);

    // Offsets point at the real sample bytes in the file.
    const third = v.samples[2]!;
    expect(Array.from(bytes.slice(third.offset, third.offset + third.size))).toEqual(new Array(12).fill(2));

    // And the frame table reorders the B-frames.
    expect(buildFrameTable(v.samples).frameToDecode).toEqual([0, 2, 3, 1, 4]);
  });

  it('never reads the media data while opening', async () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ cts: i * 1001, dts: i * 1001, sync: i % 30 === 0 }));
    const bytes = makeMp4(many);
    const { read, reads } = reader(bytes);
    const v = await demuxMp4(read, bytes.length);
    const mediaStart = Math.min(...v.samples.map((s) => s.offset));
    const mediaEnd = Math.max(...v.samples.map((s) => s.offset + s.size));
    const mediaBytesRead = reads
      .map(([a, b]) => Math.max(0, Math.min(b, mediaEnd) - Math.max(a, mediaStart)))
      .reduce((x, y) => x + y, 0);
    expect(mediaBytesRead).toBeLessThanOrEqual(16); // at most the mdat header probe
  });

  it('gives a plain error for files that are not MP4', async () => {
    const junk = new TextEncoder().encode('this is not a video file at all, honestly');
    const { read } = reader(junk);
    await expect(demuxMp4(read, junk.length)).rejects.toBeInstanceOf(DemuxError);
  });

  it('recognises MP4 from its first bytes', () => {
    expect(looksLikeMp4(makeMp4(ipbb).slice(0, 12))).toBe(true);
    expect(looksLikeMp4(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]))).toBe(false); // WebM
  });

  it('reads files with moov first (fast start) the same way', async () => {
    const bytes = makeMp4(ipbb, { moovFirst: true });
    const { read } = reader(bytes);
    const v = await demuxMp4(read, bytes.length);
    const third = v.samples[2]!;
    expect(Array.from(bytes.slice(third.offset, third.offset + third.size))).toEqual(new Array(12).fill(2));
  });

  it('reads the rotation of a portrait phone video (FR-MED-04)', async () => {
    const bytes = makeMp4(ipbb, { rotation: 90 });
    const { read } = reader(bytes);
    expect((await demuxMp4(read, bytes.length)).rotation).toBe(90);
  });
});

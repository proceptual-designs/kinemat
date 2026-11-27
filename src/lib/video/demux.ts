/**
 * MP4 and MOV demuxing with mp4box.js. Only the small boxes that describe the file (ftyp, moov)
 * are read; the media data is read later, one sample at a time, by offset. So opening a video
 * never reads or holds the whole file (hard rule 6), whether its moov box is at the start or end.
 */
import { createFile, DataStream, Endianness, MP4BoxBuffer, type Movie } from 'mp4box';
import { rotationFromMatrix } from './codecs';
import type { SampleInfo } from './frameTable';

/** Read bytes [start, end) of the file. */
export type ReadRange = (start: number, end: number) => Promise<ArrayBuffer>;

export interface DemuxedVideo {
  codec: string;
  /** Codec configuration record (avcC, hvcC, vpcC or av1C payload) for VideoDecoder. */
  description: Uint8Array | undefined;
  codedWidth: number;
  codedHeight: number;
  rotation: 0 | 90 | 180 | 270;
  durationS: number;
  /** Samples in decode order. */
  samples: SampleInfo[];
}

export class DemuxError extends Error {}

const MAX_MOOV_BYTES = 64 * 1024 * 1024; // a 60 s 240 fps clip's moov is a few MB; refuse absurd sizes

interface TopBox {
  type: string;
  start: number;
  size: number;
}

/** Walk the top-level boxes using only their headers. */
async function topLevelBoxes(read: ReadRange, fileSize: number): Promise<TopBox[]> {
  const boxes: TopBox[] = [];
  let pos = 0;
  while (pos + 8 <= fileSize && boxes.length < 1000) {
    const head = new DataView(await read(pos, Math.min(fileSize, pos + 16)));
    let size = head.getUint32(0);
    const type = String.fromCharCode(head.getUint8(4), head.getUint8(5), head.getUint8(6), head.getUint8(7));
    if (size === 1) {
      if (head.byteLength < 16) break;
      size = Number(head.getBigUint64(8));
    } else if (size === 0) {
      size = fileSize - pos;
    }
    if (size < 8 || !/^[\x20-\x7e]{4}$/.test(type)) throw new DemuxError('This file is not an MP4 or MOV video, or it is damaged.');
    boxes.push({ type, start: pos, size });
    pos += size;
  }
  return boxes;
}

export async function demuxMp4(read: ReadRange, fileSize: number): Promise<DemuxedVideo> {
  const boxes = await topLevelBoxes(read, fileSize);
  const ftyp = boxes.find((b) => b.type === 'ftyp');
  const moov = boxes.find((b) => b.type === 'moov');
  if (!moov) throw new DemuxError('This video has no index (moov box). It may be damaged or still recording.');
  if (moov.size > MAX_MOOV_BYTES) throw new DemuxError('This video index is too large to read.');
  if (boxes.some((b) => b.type === 'moof')) throw new DemuxError('Fragmented MP4 is not supported yet.');

  // Lay ftyp and moov side by side in one buffer. Sample offsets inside moov are absolute file
  // offsets, so they still point at the real media data.
  const parts = await Promise.all([ftyp, moov].filter((b): b is TopBox => !!b).map((b) => read(b.start, b.start + b.size)));
  const joined = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) {
    joined.set(new Uint8Array(p), at);
    at += p.byteLength;
  }

  const file = createFile(false);
  let movie: Movie | null = null;
  let parseError = '';
  file.onReady = (info) => (movie = info);
  file.onError = (_module, message) => (parseError = message);
  file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(joined.buffer, 0), true);
  file.flush();
  const info = movie as Movie | null;
  if (!info) throw new DemuxError(parseError || 'This video could not be read.');

  const track = info.videoTracks[0];
  if (!track) throw new DemuxError('This file has no video track.');
  const samples: SampleInfo[] = file.getTrackSamplesInfo(track.id).map((s) => ({
    cts: s.cts,
    dts: s.dts,
    timescale: s.timescale,
    isSync: s.is_sync,
    offset: s.offset,
    size: s.size,
  }));
  if (samples.length === 0) throw new DemuxError('This video has no frames.');

  return {
    codec: track.codec,
    description: codecDescription(file, track.id),
    codedWidth: track.video?.width ?? track.track_width,
    codedHeight: track.video?.height ?? track.track_height,
    rotation: rotationFromMatrix(track.matrix as unknown as ArrayLike<number>),
    durationS: track.timescale ? track.duration / track.timescale : 0,
    samples,
  };
}

/** The decoder configuration record from the sample entry, without its 8-byte box header. */
function codecDescription(file: ReturnType<typeof createFile>, trackId: number): Uint8Array | undefined {
  const trak = file.getTrackById(trackId);
  const entries = (trak?.mdia?.minf?.stbl?.stsd?.entries ?? []) as unknown as Array<Record<string, unknown>>;
  for (const entry of entries) {
    const box = (entry.avcC ?? entry.hvcC ?? entry.vpcC ?? entry.av1C) as { write(s: DataStream): void } | undefined;
    if (box) {
      const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
      box.write(stream);
      return new Uint8Array(stream.buffer as ArrayBuffer, 8);
    }
  }
  return undefined;
}

export { looksLikeMp4 } from './sniff';

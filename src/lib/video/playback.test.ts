import { describe, expect, it } from 'vitest';
import { playbackFrame } from './playback';

describe('playbackFrame (smooth playback when decoding is slow)', () => {
  const upTo = (n: number) => (f: number) => f <= n;

  it('shows the due frame when it is decoded', () => {
    expect(playbackFrame(10, 12, upTo(20))).toBe(12);
  });

  it('shows the newest decoded frame on the way when the due frame is not ready', () => {
    expect(playbackFrame(10, 15, upTo(13))).toBe(13);
  });

  it('holds the current frame when nothing ahead is decoded yet', () => {
    expect(playbackFrame(10, 15, upTo(10))).toBe(10);
  });

  it('never goes backwards and passes a restart straight through', () => {
    expect(playbackFrame(10, 10, () => false)).toBe(10);
    expect(playbackFrame(10, 4, () => false)).toBe(4); // the student moved the playhead back
  });

  it('skips a gap in what is decoded only up to the newest ready frame', () => {
    const ready = (f: number) => f === 11 || f === 14;
    expect(playbackFrame(10, 13, ready)).toBe(11);
    expect(playbackFrame(10, 14, ready)).toBe(14);
  });
});

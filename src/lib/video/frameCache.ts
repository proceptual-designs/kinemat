/**
 * Frames kept in memory, capped by bytes rather than by count (hard rule 6, NFR-PERF-03): a
 * 1080p frame is about 8 MB, a 480p one about 1.2 MB. Once a focus is set (the frame last asked
 * for, and the direction of travel), every frame behind it is dropped before any frame ahead,
 * furthest first: frames decoded ahead for playback are kept until they are reached. (Least
 * recently used dropped exactly those, because they were stored long before being shown, and
 * playback paused at every window.) With no focus, the least recently used goes first. The frame
 * being shown is pinned, and the frame just stored is never the one dropped (someone may be
 * waiting for it), so neither is closed while in use.
 */
export interface Closable {
  close(): void;
}

export class FrameCache<V extends Closable> {
  private map = new Map<number, { value: V; bytes: number }>();
  private used = 0;
  private pinned: number | null = null;
  private focusAt: { index: number; dir: 1 | -1 } | null = null;

  constructor(private readonly capBytes: number) {}

  get bytes(): number {
    return this.used;
  }

  get size(): number {
    return this.map.size;
  }

  has(index: number): boolean {
    return this.map.has(index);
  }

  /** Get a frame and mark it most recently used. */
  get(index: number): V | undefined {
    const entry = this.map.get(index);
    if (!entry) return undefined;
    this.map.delete(index);
    this.map.set(index, entry);
    return entry.value;
  }

  /** Where the student is and which way they are going: eviction keeps the frames near and ahead. */
  focus(index: number, dir: 1 | -1): void {
    this.focusAt = { index, dir };
  }

  /** Keep this frame open until another is pinned (the frame on screen). */
  pin(index: number | null): void {
    this.pinned = index;
  }

  put(index: number, value: V, bytes: number): void {
    const old = this.map.get(index);
    if (old) {
      if (old.value !== value) old.value.close();
      this.used -= old.bytes;
      this.map.delete(index);
    }
    this.map.set(index, { value, bytes });
    this.used += bytes;
    this.evict(index);
  }

  clear(): void {
    for (const { value } of this.map.values()) value.close();
    this.map.clear();
    this.used = 0;
  }

  private evict(keep: number): void {
    while (this.used > this.capBytes) {
      const victim = this.victim(keep);
      if (victim === null) return;
      const entry = this.map.get(victim)!;
      entry.value.close();
      this.used -= entry.bytes;
      this.map.delete(victim);
    }
  }

  /** The frame to drop next: any frame behind the focus before any ahead, furthest first; with no
   *  focus, the least recently used. Never `keep` or the pinned frame. */
  private victim(keep: number): number | null {
    let best: number | null = null;
    let bestScore = -Infinity;
    for (const index of this.map.keys()) {
      if (index === this.pinned || index === keep) continue;
      if (!this.focusAt) return index; // least recently used: the map keeps use order
      const d = (index - this.focusAt.index) * this.focusAt.dir;
      const score = d < 0 ? 1e9 - d : d;
      if (score > bestScore) [best, bestScore] = [index, score];
    }
    return best;
  }
}

/** Bytes for one decoded RGBA frame. */
export function frameBytes(width: number, height: number): number {
  return width * height * 4;
}

/**
 * The decoded-frame cache cap for a device, from the memory the browser reports
 * (navigator.deviceMemory, in GB, rounded down and capped at 8; absent in Firefox and Safari).
 * 192 MB is a fifth of a 1 GB Android Go phone, where Chrome itself already takes about 150 MB
 * and the system kills tabs to stay alive; a smaller cache there keeps room for the rest
 * (NFR-PERF-03). It stays large enough for a 1080p window of 6 frames, so stepping does not decode
 * from the keyframe for every frame.
 */
export function cacheBytesFor(deviceMemoryGB: number | undefined): number {
  const MB = 1024 * 1024;
  if (deviceMemoryGB === undefined || !Number.isFinite(deviceMemoryGB) || deviceMemoryGB <= 0) return 192 * MB;
  if (deviceMemoryGB <= 1) return 96 * MB;
  if (deviceMemoryGB <= 2) return 128 * MB;
  return 192 * MB;
}

/** How many frames to decode around a request so the window fits the cap with room to spare. */
export function windowFrames(capBytes: number, width: number, height: number, max = 60): number {
  return Math.max(2, Math.min(max, Math.floor((capBytes * 0.5) / Math.max(1, frameBytes(width, height)))));
}

/**
 * Frames to decode around frame `i`, weighted towards the direction of travel: forwards (1) mostly
 * ahead, backwards (-1) mostly behind, so stepping either way finds the next frames ready
 * (NFR-PERF-01). Inclusive [from, to], clamped to the video.
 */
export function missRange(i: number, dir: 1 | -1, window: number, last: number): [number, number] {
  const back = Math.floor(window / 4);
  let [from, to] = dir === 1 ? [i - back, i - back + window - 1] : [i + back - window + 1, i + back];
  // Near an end, slide the window back inside the video rather than shrink it.
  if (from < 0) [from, to] = [0, to - from];
  if (to > last) [from, to] = [from - (to - last), last];
  return [Math.max(0, from), Math.min(last, to)];
}

/**
 * A decode range for a miss at frame `i`, without the frames at its near end (behind `i`, in the
 * direction of travel) that are already cached or being decoded: they would only be decoded again.
 */
export function trimRange(from: number, to: number, i: number, dir: 1 | -1, ready: (f: number) => boolean): [number, number] {
  if (dir === 1) while (from < i && ready(from)) from++;
  else while (to > i && ready(to)) to--;
  return [from, to];
}

/**
 * After showing frame `i`: the next range to decode before the student gets there, or null when
 * the frames three quarters of a window ahead (in the direction of travel) are already cached or
 * requested. Asking that early leaves playback at 1x most of a window's time to decode the next
 * one; at half a window, slower devices ran out of frames and paused (the cache holds two windows).
 */
export function prefetchRange(i: number, dir: 1 | -1, window: number, last: number, ready: (f: number) => boolean): [number, number] | null {
  const edge = Math.max(0, Math.min(last, i + dir * Math.floor((window * 3) / 4)));
  if (ready(edge)) return null;
  let f = i + dir;
  while (f >= 0 && f <= last && f !== edge + dir && ready(f)) f += dir;
  if (f < 0 || f > last) return null;
  return dir === 1 ? [f, Math.min(last, f + window - 1)] : [Math.max(0, f - window + 1), f];
}


/**
 * Frames kept in memory, capped by bytes rather than by count (hard rule 6, NFR-PERF-03): a
 * 1080p frame is about 8 MB, a 480p one about 1.2 MB. The least recently used frame is closed
 * and dropped first. The frame being shown is pinned so it is never closed while on screen.
 */
export interface Closable {
  close(): void;
}

export class FrameCache<V extends Closable> {
  private map = new Map<number, { value: V; bytes: number }>();
  private used = 0;
  private pinned: number | null = null;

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
    this.evict();
  }

  clear(): void {
    for (const { value } of this.map.values()) value.close();
    this.map.clear();
    this.used = 0;
  }

  private evict(): void {
    for (const [index, entry] of this.map) {
      if (this.used <= this.capBytes) break;
      if (index === this.pinned) continue;
      entry.value.close();
      this.used -= entry.bytes;
      this.map.delete(index);
    }
  }
}

/** Bytes for one decoded RGBA frame. */
export function frameBytes(width: number, height: number): number {
  return width * height * 4;
}

/** How many frames to decode around a request so the window fits the cap with room to spare. */
export function windowFrames(capBytes: number, width: number, height: number, max = 60): number {
  return Math.max(2, Math.min(max, Math.floor((capBytes * 0.5) / Math.max(1, frameBytes(width, height)))));
}

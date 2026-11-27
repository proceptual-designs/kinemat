/** Contract between the video layer and the rest of the app (SRS section 8).
 *  Implementations: WebCodecs in a worker (preferred), and an HTMLVideoElement
 *  fallback using requestVideoFrameCallback. Not implemented yet. */

export interface FrameSource {
  readonly width: number;
  readonly height: number;
  /** Presentation timestamps in integer microseconds, one per frame. */
  readonly ptsUs: readonly number[];
  /** True when frame timing is approximate (fallback path): show the timing badge. */
  readonly approximateTiming: boolean;
  getFrame(index: number): Promise<ImageBitmap>;
  close(): void;
}

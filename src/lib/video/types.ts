/** Contract between the video layer and the rest of the app (SRS section 8).
 *  Implementations: WebCodecs in a worker (exact frame times), and an HTMLVideoElement
 *  fallback using requestVideoFrameCallback (approximate timing, shown with a badge). */

export interface FrameSource {
  /** Coded picture size, before rotation. */
  readonly width: number;
  readonly height: number;
  /** Clockwise rotation to display the picture upright (FR-MED-04). */
  readonly rotation: 0 | 90 | 180 | 270;
  /** Presentation timestamps in integer microseconds from 0, one per frame. */
  readonly ptsUs: readonly number[];
  /** True when frame timing is approximate (fallback path): show the timing badge. */
  readonly approximateTiming: boolean;
  /** Plain codec name for messages, for example "H.264". */
  readonly codecLabel: string;
  /** The WebCodecs decoder asked for (Settings), for the diagnostics readout; absent on the fallback path. */
  readonly decoder?: string;
  /**
   * The decoded frame at `index`. The bitmap belongs to the source's byte-capped cache: draw it
   * straight away and do not keep it, because it may be closed once other frames are decoded.
   */
  /** `stepping`: the request comes from the student moving through the video (its direction steers prefetching). */
  getFrame(index: number, stepping?: boolean): Promise<ImageBitmap>;
  /** True when frame `index` can be shown at once. Playback waits for frames that are not, rather
   *  than pausing and jumping (see `src/lib/video/playback.ts`). */
  hasFrame(index: number): boolean;
  close(): void;
}

/** Why a video could not be opened, with a plain-English message for the user (FR-MED-02). */
export class VideoOpenError extends Error {
  constructor(
    message: string,
    readonly kind: 'unsupported-codec' | 'unreadable' | 'no-decoder' | 'frame-order',
    readonly codecLabel?: string,
  ) {
    super(message);
  }
}

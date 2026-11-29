/** Plain-English codec names and rotation, for messages and upright display (FR-MED-02, FR-MED-04). */

/** "avc1.64001f" -> "H.264", "hvc1..." -> "HEVC (H.265)". */
export function codecName(codec: string): string {
  const c = codec.toLowerCase();
  if (c.startsWith('avc1') || c.startsWith('avc3')) return 'H.264';
  if (c.startsWith('hvc1') || c.startsWith('hev1')) return 'HEVC (H.265)';
  if (c.startsWith('av01')) return 'AV1';
  if (c.startsWith('vp09') || c === 'vp9') return 'VP9';
  if (c.startsWith('vp08') || c === 'vp8') return 'VP8';
  if (c.startsWith('mp4v')) return 'MPEG-4 Part 2';
  if (c.startsWith('apcn') || c.startsWith('apch') || c.startsWith('ap4')) return 'Apple ProRes';
  return codec || 'an unknown format';
}

/** Clockwise rotation, in degrees, from an ISO BMFF track matrix (16.16 fixed point, a b u / c d v / x y w). */
export function rotationFromMatrix(matrix: ArrayLike<number> | undefined): 0 | 90 | 180 | 270 {
  if (!matrix || matrix.length < 4) return 0;
  const a = matrix[0]! / 65536;
  const b = matrix[1]! / 65536;
  const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  const snapped = (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
  return snapped as 0 | 90 | 180 | 270;
}

/** Size of the picture once rotated upright. */
export function uprightSize(width: number, height: number, rotation: 0 | 90 | 180 | 270): { width: number; height: number } {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

/** The decoder asked for in Settings: Default (below), or Software or Hardware wherever the browser has one. */
export type DecoderChoice = 'default' | 'software' | 'hardware';

/** Largest picture (in pixels) decoded in software: 1080p. Larger videos are left to the hardware decoder. */
export const SOFTWARE_MAX_PIXELS = 1920 * 1088;

/**
 * The decoder setup to use: the browser's software decoder when it has one for this video and the
 * picture is 1080p or smaller, else whatever it offers; null when it cannot decode the video at
 * all (FR-MED-02).
 *
 * Software first because of frame accuracy (FR-CLP-07, AT-02): on a Pixel 6 (Android 17,
 * Chrome 158) the hardware H.264 decoder returned the previous picture, with the right
 * timestamp, for the last 6 to 8 frames of every decode window, so the video and the
 * autotracker showed and measured the wrong frame. The software decoder got every frame right,
 * and was faster at the sizes Kinemat steps through (1080p: about 50 against 19 frames a second).
 * Above 1080p (4K) a software decoder may be too slow on low-end devices (NFR-PERF-01), so those
 * stay with the hardware decoder; the worker also falls back to it if the software one fails.
 *
 * `choice` (Settings) overrides this: Software at any size, or Hardware, when the browser has that
 * decoder for the video; otherwise whatever it offers.
 */
export async function chooseDecoder(
  config: VideoDecoderConfig,
  isSupported: (c: VideoDecoderConfig) => Promise<{ supported?: boolean }>,
  choice: DecoderChoice = 'default',
): Promise<VideoDecoderConfig | null> {
  const ok = (c: VideoDecoderConfig) => isSupported(c).then((s) => !!s.supported, () => false);
  const small = (config.codedWidth ?? 0) * (config.codedHeight ?? 0) <= SOFTWARE_MAX_PIXELS;
  const wanted: HardwareAcceleration | null = choice === 'hardware' ? 'prefer-hardware' : choice === 'software' || small ? 'prefer-software' : null;
  if (wanted) {
    const c: VideoDecoderConfig = { ...config, hardwareAcceleration: wanted };
    if (await ok(c)) return c;
  }
  return (await ok(config)) ? config : null;
}

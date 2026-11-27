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

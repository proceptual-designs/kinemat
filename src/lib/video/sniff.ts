/** Cheap container sniffing, kept apart from demux.ts so the main bundle does not pull in mp4box. */

/** True when a file looks like MP4/MOV (ISO BMFF) from its first bytes. */
export function looksLikeMp4(head: Uint8Array): boolean {
  if (head.length < 8) return false;
  const type = String.fromCharCode(head[4]!, head[5]!, head[6]!, head[7]!);
  return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(type);
}

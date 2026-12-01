/**
 * What a file dropped on the New project screen is: a video to start a project from, or a
 * project file to open. Decided from the name and type only; the file itself is checked later
 * (probe or import), so a wrong guess still ends in a plain-English message.
 */
export type Dropped = { kind: 'video'; file: File } | { kind: 'project'; file: File } | { kind: 'none' };

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|3gp)$/i;

export function classifyDrop(files: ArrayLike<File> | null | undefined): Dropped {
  const file = files?.[0];
  if (!file) return { kind: 'none' };
  // The same files the Open a project file picker accepts (a .kinemat file renamed .zip too).
  if (/\.(kinemat|zip)$/i.test(file.name) || file.type === 'application/vnd.kinemat+zip' || file.type === 'application/zip') return { kind: 'project', file };
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return { kind: 'video', file };
  return { kind: 'none' };
}

/** True when a drag carries files (not text or a link), so the page should accept it. */
export function dragHasFiles(dt: DataTransfer | null): boolean {
  return !!dt && Array.from(dt.types).includes('Files');
}

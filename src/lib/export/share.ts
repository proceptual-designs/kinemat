/**
 * Hand a file to the student (FR-PRJ-05): the Web Share API where it can share files (phones,
 * tablets), otherwise a download (Chromebooks, desktops). Nothing leaves the device unless the
 * student picks a share target.
 */
/** 'retry': the browser refused to share because preparing the file outlasted the tap (a long
 *  video); ask for another tap and call `shareFile` then. */
export type ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'retry';

export async function shareOrDownload(
  blob: Blob,
  fileName: string,
  type = blob.type || 'application/octet-stream',
  /** On the first try a refusal may only mean the tap expired; on a second tap it means sharing is not allowed. */
  canRetry = true,
): Promise<ShareResult> {
  const file = new File([blob], fileName, { type });
  const nav = globalThis.navigator as Navigator | undefined;
  if (nav?.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: fileName });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      if (err instanceof DOMException && err.name === 'NotAllowedError' && canRetry) return 'retry';
      // Share failed for another reason (too large, no target): fall back to a download.
    }
  }
  download(file, fileName);
  return 'downloaded';
}

/** Share (or download) a file that is already prepared, straight from a tap. */
export async function shareFile(file: File): Promise<ShareResult> {
  return shareOrDownload(file, file.name, file.type, false);
}

export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  // Revoke later: some browsers read the URL after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Copy text for pasting into a spreadsheet (FR-EXP-02). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** A file-name-safe version of a project name. */
export function safeBase(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'kinemat';
}

/**
 * Open a video for frame-by-frame work. Prefer WebCodecs (exact frame times from the container);
 * fall back to the video element (approximate timing, with a badge); if neither can show it,
 * explain the cause and the next step in plain English (FR-MED-02, AT-11).
 */
import { storedDecoder } from '../app/settings';
import { t } from '../i18n';
import { looksLikeMp4 } from './sniff';
import { ElementSource } from './elementSource';
import { VideoOpenError, type FrameSource } from './types';
import { WebCodecsSource } from './webcodecsSource';

export async function openVideo(file: File): Promise<FrameSource> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  let codecLabel = '';
  let reason = '';

  if (looksLikeMp4(head) && typeof VideoDecoder !== 'undefined' && typeof Worker !== 'undefined') {
    try {
      return await WebCodecsSource.open(file, undefined, storedDecoder());
    } catch (err) {
      if (err instanceof VideoOpenError) {
        // A frame-order failure means WebCodecs can decode this codec, just not in order here.
        codecLabel = err.kind === 'frame-order' ? '' : (err.codecLabel ?? '');
        if (err.kind === 'unreadable') reason = err.message;
      } else {
        reason = err instanceof Error ? err.message : String(err);
      }
    }
  }

  try {
    return await ElementSource.open(file, codecLabel);
  } catch {
    if (codecLabel) {
      throw new VideoOpenError(`${t('video.unsupportedCodec', { codec: codecLabel })} ${t('video.nextStep')}`, 'unsupported-codec', codecLabel);
    }
    throw new VideoOpenError(reason ? t('video.unreadable', { detail: reason }) : t('new.cannotPlay'), 'unreadable');
  }
}

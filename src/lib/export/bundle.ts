/**
 * The `.kinemat` project file (DM-04, FR-PRJ-04): a ZIP of project.json, the video stored
 * uncompressed under media/, and thumbnail.jpg. The analysis-only file leaves the video out; the
 * project still records its name, size, duration and SHA-256, so import can ask for the matching
 * video. Imports are size-limited, validated against the schema, and checked for unsafe paths
 * (NFR-SEC-03).
 */
import { t } from '../i18n';
import { migrateProject, ProjectFormatError, type Project } from '../project/schema';
import { entryBytes, MAX_ZIP_BYTES, readZip, writeZip, ZipError, type ZipInput } from './zip';

export const BUNDLE_EXTENSION = '.kinemat';
export const BUNDLE_MIME = 'application/vnd.kinemat+zip';
/** project.json larger than this is not a real project (marks for 8 tracks x 100 000 frames fit easily). */
export const MAX_PROJECT_JSON = 20 * 1024 * 1024;
const MAX_THUMBNAIL = 2 * 1024 * 1024;

export interface BundleParts {
  project: Project;
  /** The video, for a whole-project file. */
  media?: Blob;
  thumbnail?: Blob | null;
}

/** The file name inside the bundle for the video: `media/<original name>`, made safe. */
export function mediaEntryName(project: Project): string {
  const base = project.media.name.replace(/^.*[\\/]/, '').replace(/[\u0000-\u001f]/g, '').trim() || 'video';
  return `media/${base.slice(-200)}`;
}

/** A file name for the bundle: the project name, made safe for every file system. */
export function bundleFileName(project: Project, analysisOnly: boolean): string {
  const base =
    project.name
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'project';
  return `${base}${analysisOnly ? ' (analysis)' : ''}${BUNDLE_EXTENSION}`;
}

export async function writeBundle(parts: BundleParts, onProgress?: (fraction: number) => void): Promise<Blob> {
  const project: Project = { ...parts.project, media: { ...parts.project.media, file: mediaEntryName(parts.project) } };
  const entries: ZipInput[] = [{ name: 'project.json', data: new Blob([JSON.stringify(project, null, 1)], { type: 'application/json' }) }];
  if (parts.media) entries.push({ name: project.media.file, data: parts.media });
  if (parts.thumbnail) entries.push({ name: 'thumbnail.jpg', data: parts.thumbnail });
  const zip = await writeZip(entries, new Date(), onProgress);
  return new Blob([zip], { type: BUNDLE_MIME });
}

export class BundleError extends Error {}

export interface ReadBundle {
  project: Project;
  /** The video, or null for an analysis-only file. */
  media: Blob | null;
  thumbnail: Blob | null;
}

/** Open a `.kinemat` file. Throws BundleError with a plain-English message if it cannot be used. */
export async function readBundle(file: Blob, maxBytes = MAX_ZIP_BYTES): Promise<ReadBundle> {
  if (file.size > maxBytes) throw new BundleError(t('bundle.tooLarge'));
  let entries;
  try {
    entries = await readZip(file);
  } catch (err) {
    throw new BundleError(err instanceof ZipError ? t('bundle.notProject', { detail: err.message }) : t('bundle.unreadable'));
  }
  const json = entries.find((e) => e.name === 'project.json');
  if (!json) throw new BundleError(t('bundle.notProject', { detail: 'no project.json inside' }));
  if (json.size > MAX_PROJECT_JSON || json.compressedSize > MAX_PROJECT_JSON) throw new BundleError(t('bundle.projectTooLarge'));
  let project: Project;
  try {
    const bytes = await entryBytes(json, MAX_PROJECT_JSON); // checksum-checked
    project = migrateProject(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (err) {
    throw new BundleError(err instanceof ProjectFormatError ? err.message : t('bundle.damaged'));
  }
  const videos = entries.filter((e) => e.name.startsWith('media/'));
  if (videos.length > 1) throw new BundleError(t('bundle.twoVideos'));
  const v = videos[0];
  if (v && v.method !== 0) throw new BundleError(t('bundle.videoCompressed'));
  const thumb = entries.find((e) => e.name === 'thumbnail.jpg' && e.size <= MAX_THUMBNAIL && e.compressedSize <= MAX_THUMBNAIL);
  return {
    project,
    media: v ? new Blob([v.raw], { type: project.media.mimeType || 'video/mp4' }) : null,
    thumbnail: thumb ? await entryBytes(thumb, MAX_THUMBNAIL).then((b) => new Blob([b as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), () => null) : null,
  };
}

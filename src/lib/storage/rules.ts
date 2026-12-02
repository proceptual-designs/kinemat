/** Pure storage rules for the project list, the Recently deleted bin and shared media.
 *  Kept free of IndexedDB and OPFS so they can be unit tested. */
import type { Project } from '../project/schema';

export const BIN_DAYS = 30;
const DAY_MS = 86_400_000;

/** What the project store keeps for each project. */
export interface ProjectRecord {
  project: Project;
  /** ISO time the project was moved to Recently deleted; null while it is in Your projects. */
  deletedAt: string | null;
  /** Small JPEG of the clip's start frame, or null until one has been made. */
  thumbnail: Blob | null;
}

export function isInBin(r: ProjectRecord): boolean {
  return r.deletedAt !== null;
}

/** Whole days left before a binned project is deleted for good (never below 0). */
export function daysLeft(r: ProjectRecord, now: number): number {
  if (r.deletedAt === null) return BIN_DAYS;
  const elapsed = now - Date.parse(r.deletedAt);
  return Math.max(0, BIN_DAYS - Math.floor(elapsed / DAY_MS));
}

export function isExpired(r: ProjectRecord, now: number): boolean {
  return r.deletedAt !== null && now - Date.parse(r.deletedAt) >= BIN_DAYS * DAY_MS;
}

/** Your projects, most recently edited first. */
export function activeProjects(records: readonly ProjectRecord[]): ProjectRecord[] {
  return records.filter((r) => !isInBin(r)).sort((a, b) => b.project.modified.localeCompare(a.project.modified));
}

/** The bin, most recently deleted first. */
export function binnedProjects(records: readonly ProjectRecord[]): ProjectRecord[] {
  return records.filter(isInBin).sort((a, b) => b.deletedAt!.localeCompare(a.deletedAt!));
}

/** Media hashes still used by any project, including binned ones (they can be restored). */
export function referencedMedia(records: readonly ProjectRecord[]): Set<string> {
  return new Set(records.map((r) => r.project.media.sha256));
}

/** Stored media files that no project uses any more, so they can be deleted. */
export function unreferencedMedia(stored: Iterable<string>, records: readonly ProjectRecord[]): string[] {
  const used = referencedMedia(records);
  return [...stored].filter((hash) => !used.has(hash));
}

/** Bytes that emptying these binned records would free: media used only by them. */
export function bytesFreedBy(binned: readonly ProjectRecord[], all: readonly ProjectRecord[]): number {
  const leaving = new Set(binned.map((r) => r.project.id));
  const stillUsed = referencedMedia(all.filter((r) => !leaving.has(r.project.id)));
  const freed = new Map<string, number>();
  for (const r of binned) {
    if (!stillUsed.has(r.project.media.sha256)) freed.set(r.project.media.sha256, r.project.media.bytes);
  }
  return [...freed.values()].reduce((sum, b) => sum + b, 0);
}

/** A copy of a project with a new id and name. It shares the original's media (no extra video space).
 *  The copy has not been exported yet, so its Export step is not ticked. */
export function duplicateRecord(r: ProjectRecord, newId: string, newName: string, nowIso: string): ProjectRecord {
  const project = structuredClone(r.project);
  project.id = newId;
  project.name = newName;
  project.created = nowIso;
  project.modified = nowIso;
  delete project.exported;
  return { project, deletedAt: null, thumbnail: r.thumbnail };
}

/** Total marks across all tracks, for the project card. */
export function markCount(p: Project): number {
  return p.tracks.reduce((n, tr) => n + Object.keys(tr.marks).length, 0);
}

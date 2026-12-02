/**
 * Rescue copy (NFR-REL-01, AT-07): when the page is hidden or closed with changes not yet in
 * IndexedDB, the project is also written synchronously to localStorage. An IndexedDB write
 * started while the page unloads may never finish; a localStorage write always has. On reopen, a
 * rescue copy newer than the stored project wins and is saved properly, then removed. "Newer"
 * compares `modified`, which the workspace stamps when it captures each change (not when a write
 * finishes), so a slow save of older content can never make a newer rescue look stale.
 *
 * Only project JSON is kept here, never media. If localStorage is full or unavailable the rescue
 * is skipped: the normal autosave still runs.
 */
import { migrateProject, type Project } from '../project/schema';

const PREFIX = 'kinemat:rescue:';

interface Rescue {
  /** Epoch ms when the rescue was written. */
  at: number;
  project: Project;
}

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // some privacy modes throw on access
  }
}

export function writeRescue(project: Project, now = Date.now(), s: Storage | null = store()): void {
  if (!s) return;
  try {
    s.setItem(PREFIX + project.id, JSON.stringify({ at: now, project } satisfies Rescue));
  } catch {
    // Quota or privacy mode: the IndexedDB save is still on its way.
  }
}

/** Project ids with a rescue copy (to drop ones whose project no longer exists). */
export function rescueIds(s: Storage | null = store()): string[] {
  if (!s) return [];
  const ids: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(PREFIX)) ids.push(k.slice(PREFIX.length));
    }
  } catch {
    return [];
  }
  return ids;
}

export function clearRescue(id: string, s: Storage | null = store()): void {
  try {
    s?.removeItem(PREFIX + id);
  } catch {
    // nothing to do
  }
}

/**
 * The rescued project if it is newer than the stored one and valid; otherwise null. A stale or
 * damaged rescue is removed. Newer: a later `modified`, or the same content exported since (the
 * Export tick leaves `modified` alone, so it is compared on its own).
 */
export function takeRescue(id: string, stored: string | Pick<Project, 'modified' | 'exported'>, s: Storage | null = store()): Project | null {
  const { modified: storedModified, exported: storedExported } = typeof stored === 'string' ? { modified: stored, exported: undefined } : stored;
  if (!s) return null;
  let raw: string | null = null;
  try {
    raw = s.getItem(PREFIX + id);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<Rescue>;
    const p = migrateProject(r.project); // validates (NFR-SEC-03)
    const then = Date.parse(storedModified);
    const mine = Date.parse(p.modified);
    const newlyExported = p.exported !== undefined && (storedExported === undefined || Date.parse(p.exported) > Date.parse(storedExported));
    if (p.id === id && (!Number.isFinite(then) || mine > then || (mine === then && newlyExported))) return p;
  } catch {
    // damaged: fall through and drop it
  }
  clearRescue(id, s);
  return null;
}

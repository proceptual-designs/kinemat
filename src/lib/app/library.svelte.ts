/** The project library: what the Home and Recently deleted screens show and change.
 *  Thin glue over the stores; the rules live in storage/rules.ts and are unit tested there. */
import { t } from '../i18n';
import { newProject, type Project } from '../project/schema';
import { isQuotaError, openMediaStore, type MediaStore } from '../storage/mediaStore';
import { requestPersistence, storageInfo, type StorageInfo } from '../storage/persist';
import { clearRescue, rescueIds, takeRescue } from '../storage/rescue';
import { openProjectStore, type ProjectStore } from '../storage/projectStore';
import {
  activeProjects, binnedProjects, bytesFreedBy, duplicateRecord, isExpired, unreferencedMedia, type ProjectRecord,
} from '../storage/rules';
import { probeVideo } from '../video/probe';

export class Library {
  records = $state<ProjectRecord[]>([]);
  status = $state<'loading' | 'ready' | 'error'>('loading');
  errorText = $state('');
  storage = $state<StorageInfo | null>(null);
  /** Set when a save failed because the device is full; the app shows the storage-full dialog. */
  storageFull = $state<{ name: string } | null>(null);

  active = $derived(activeProjects(this.records));
  binned = $derived(binnedProjects(this.records));
  binBytes = $derived(bytesFreedBy(this.binned, this.records));

  /** Set when video storage (OPFS) cannot be opened: projects still list, but no new videos can be added. */
  mediaProblem = $state('');

  private store!: ProjectStore;
  private media: MediaStore | null = null;

  async init(now = Date.now()): Promise<void> {
    try {
      this.store = await openProjectStore();
    } catch (err) {
      this.errorText = t('storage.unavailable', { detail: errorMessage(err) });
      this.status = 'error';
      return;
    }
    try {
      this.media = await openMediaStore();
    } catch (err) {
      // Keep going: the project list must still show, so work can be exported (NFR-REL-01).
      this.mediaProblem = t('storage.mediaUnavailable', { detail: errorMessage(err) });
    }
    try {
      await this.housekeeping(now);
      await this.refresh();
      await this.applyRescues();
      this.status = 'ready';
    } catch (err) {
      this.errorText = t('storage.unavailable', { detail: errorMessage(err) });
      this.status = 'error';
    }
  }

  async refresh(): Promise<void> {
    this.records = await this.store.all();
    // The storage meter must never hold up the project list.
    void storageInfo().then((info) => (this.storage = info));
  }

  /** Save any rescue copy newer than its stored project (a tab closed mid-save, AT-07). */
  private async applyRescues(): Promise<void> {
    // Rescues of projects that no longer exist are dropped.
    const known = new Set(this.records.map((r) => r.project.id));
    for (const id of rescueIds()) if (!known.has(id)) clearRescue(id);
    let any = false;
    for (const r of this.records) {
      const p = takeRescue(r.project.id, r.project.modified);
      if (!p) continue;
      try {
        await this.write({ ...r, project: p });
        clearRescue(r.project.id);
        any = true;
      } catch {
        // Storage still full: keep the rescue; the workspace opens from it (NFR-REL-01).
      }
    }
    if (any) await this.refresh();
  }

  /** Delete bin items older than 30 days, then any media no project uses. */
  async housekeeping(now: number): Promise<void> {
    const all = await this.store.all();
    const keep: ProjectRecord[] = [];
    for (const r of all) {
      if (isExpired(r, now)) await this.store.remove(r.project.id);
      else keep.push(r);
    }
    if (!this.media) return;
    for (const hash of unreferencedMedia(await this.media.list(), keep)) await this.media.remove(hash);
  }

  find(id: string): ProjectRecord | undefined {
    return this.records.find((r) => r.project.id === id);
  }

  async mediaFile(hash: string): Promise<File> {
    if (!this.media) throw new Error(this.mediaProblem);
    return this.media.get(hash);
  }

  /** Make a project from a chosen video: check it plays, store it once by hash, then save the project. */
  async createFromFile(file: File, onProgress?: (fraction: number) => void): Promise<string> {
    const media = this.media;
    if (!media) throw new Error(this.mediaProblem);
    const probe = await probeVideo(file);
    void requestPersistence();
    const name = file.name;
    const sha256 = await this.guard(t('home.newProject'), () => media.put(file, onProgress));
    const now = new Date().toISOString();
    const project = newProject(crypto.randomUUID(), {
      name, bytes: file.size, mimeType: file.type || 'video/mp4', durationS: probe.durationS, sha256, width: probe.width, height: probe.height,
    }, now);
    await this.write({ project, deletedAt: null, thumbnail: probe.thumbnail });
    await this.refresh();
    return project.id;
  }

  /** Save a project as given. The workspace stamps `modified` when it captures a change, so the
   *  stored time says how new the content is (the rescue copy compares against it). `quiet` (an
   *  automatic retry) does not reopen the storage-full dialog. */
  async saveProject(project: Project, opts: { quiet?: boolean } = {}): Promise<void> {
    const rec = this.find(project.id);
    if (!rec) return;
    await this.write({ ...rec, project }, opts.quiet);
    await this.refresh();
  }

  async rename(id: string, name: string): Promise<void> {
    const rec = this.find(id);
    const clean = name.trim().slice(0, 200);
    if (!rec || !clean) return;
    await this.write({ ...rec, project: { ...rec.project, name: clean, modified: new Date().toISOString() } });
    await this.refresh();
  }

  async duplicate(id: string): Promise<string | null> {
    const rec = this.find(id);
    if (!rec) return null;
    // Snapshot first: the record is a reactive proxy, which structuredClone cannot copy.
    const plain = $state.snapshot(rec) as ProjectRecord;
    const copy = duplicateRecord(plain, crypto.randomUUID(), t('copy.suffix', { name: rec.project.name }), new Date().toISOString());
    await this.write(copy);
    await this.refresh();
    return copy.project.name;
  }

  async moveToBin(id: string): Promise<void> {
    const rec = this.find(id);
    if (!rec) return;
    await this.write({ ...rec, deletedAt: new Date().toISOString() });
    await this.refresh();
  }

  async restore(id: string): Promise<void> {
    const rec = this.find(id);
    if (!rec) return;
    await this.write({ ...rec, deletedAt: null });
    await this.refresh();
  }

  /** Delete binned projects for good, then any media nothing else uses. */
  async deleteForGood(ids: string[]): Promise<void> {
    for (const id of ids) {
      await this.store.remove(id);
      clearRescue(id);
    }
    await this.housekeeping(Date.now());
    await this.refresh();
  }

  async emptyBin(): Promise<void> {
    await this.deleteForGood(this.binned.map((r) => r.project.id));
  }

  /** Write a record; a full device opens the storage-full dialog instead of losing the change silently. */
  private async write(record: ProjectRecord, quiet = false): Promise<void> {
    await this.guard(record.project.name, () => this.store.put($state.snapshot(record) as ProjectRecord), quiet);
  }

  private async guard<T>(name: string, fn: () => Promise<T>, quiet = false): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (isQuotaError(err) && !quiet) this.storageFull = { name };
      throw err;
    }
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

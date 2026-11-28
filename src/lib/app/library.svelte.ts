/** The project library: what the Home and Recently deleted screens show and change.
 *  Thin glue over the stores; the rules live in storage/rules.ts and are unit tested there. */
import { t } from '../i18n';
import { newProject, type Project } from '../project/schema';
import { isQuotaError, openMediaStore, type MediaStore } from '../storage/mediaStore';
import { requestPersistence, storageInfo, type StorageInfo } from '../storage/persist';
import { clearRescue, rescueIds, takeRescue } from '../storage/rescue';
import { openProjectStore, type ProjectStore } from '../storage/projectStore';
import {
  activeProjects, binnedProjects, bytesFreedBy, duplicateRecord, isExpired, referencedMedia, unreferencedMedia, type ProjectRecord,
} from '../storage/rules';
import { BundleError, readBundle } from '../export/bundle';
import { readTruth, SampleError, sampleSetup, sampleUrl, type SampleId } from './samples';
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

  /** True when this device has the project's video. */
  async hasMedia(hash: string): Promise<boolean> {
    return !!this.media && (await this.media.has(hash));
  }

  /**
   * Open a `.kinemat` file (FR-PRJ-04, AT-05). A whole-project file brings its video; an
   * analysis-only file needs the video attached later (`needsVideo`). An id already in use (the
   * same project imported twice) gets a new id and a "(imported)" name, so nothing is overwritten.
   * A file that is not a usable project comes back as `{ ok: false, message }` (plain English).
   * Where video storage cannot open, the analysis is still imported (the video is left out).
   */
  async importFile(
    file: File,
    onProgress?: (fraction: number) => void,
  ): Promise<{ ok: true; id: string; needsVideo: boolean } | { ok: false; message: string }> {
    let b;
    try {
      b = await readBundle(file);
    } catch (err) {
      if (err instanceof BundleError) return { ok: false, message: err.message };
      throw err;
    }
    let project = b.project;
    if (this.find(project.id)) project = { ...project, id: crypto.randomUUID(), name: t('import.copyName', { name: project.name }) };
    const media = this.media;
    if (b.media && media) {
      const video = new File([b.media], project.media.name, { type: project.media.mimeType || 'video/mp4' });
      const sha256 = await this.guard(project.name, () => media.put(video, onProgress));
      if (sha256 !== project.media.sha256) {
        // Damaged in transit, or swapped: the marks would point at the wrong frames. Remove the
        // stored copy unless another project uses that exact video.
        if (!referencedMedia(this.records).has(sha256)) await media.remove(sha256);
        return { ok: false, message: t('bundle.wrongVideo') };
      }
    }
    project = { ...project, modified: new Date().toISOString() };
    await this.write({ project, deletedAt: null, thumbnail: b.thumbnail });
    await this.refresh();
    return { ok: true, id: project.id, needsVideo: !(await this.hasMedia(project.media.sha256)) };
  }

  /**
   * Attach the video an analysis-only project needs. It must be the same file (same SHA-256), so
   * frame numbers and times mean what they meant when the marks were made.
   */
  async attachMedia(id: string, file: File, onProgress?: (fraction: number) => void): Promise<'ok' | 'mismatch'> {
    const rec = this.find(id);
    const media = this.media;
    if (!rec) return 'mismatch';
    if (!media) throw new Error(this.mediaProblem);
    if (file.size !== rec.project.media.bytes) return 'mismatch'; // a different size cannot be the same file
    // One pass: store it (hashing as it goes), then compare; a different file is removed again.
    const hash = await this.guard(rec.project.name, () => media.put(file, onProgress));
    if (hash !== rec.project.media.sha256) {
      if (!referencedMedia(this.records).has(hash)) await media.remove(hash);
      return 'mismatch';
    }
    return 'ok';
  }

  /**
   * Open a sample (FR-PRJ-06): fetch its clip and description (precached, so this works offline)
   * and make an editable copy named `name`, with the scale and axes already set. Throws
   * SampleError: 'missing' (not served, or not what was asked for: a static host may answer a
   * missing file with the app's own page), 'damaged', or 'mismatch' (the clip is not the size its
   * description gives).
   */
  async createFromSample(id: SampleId, name: string, onProgress?: (fraction: number) => void): Promise<string> {
    // One abort for both downloads: if either fails, the other stops too.
    const abort = new AbortController();
    const get = async (url: string, type: string) => {
      const r = await fetch(url, { signal: abort.signal }).catch(() => null);
      if (!r || !r.ok || !(r.headers.get('content-type') ?? '').includes(type)) throw new SampleError('missing');
      return r;
    };
    let video: Blob;
    let truth: ReturnType<typeof readTruth>;
    try {
      const [videoRes, truthRes] = await Promise.all([get(sampleUrl(id, 'mp4'), 'video/'), get(sampleUrl(id, 'json'), 'json')]);
      truth = readTruth(await truthRes.json().catch(() => null));
      // The body can still fail after the headers arrived (a dropped connection).
      video = await videoRes.blob().catch(() => {
        throw new SampleError('missing');
      });
    } catch (err) {
      abort.abort();
      throw err;
    }
    const setup = sampleSetup(truth);
    const file = new File([video], `${name}.mp4`, { type: 'video/mp4' });
    return this.createFromFile(file, onProgress, (p) => ({ ...p, ...setup }), (size) => {
      // Checked before the video is stored, so a mismatch leaves nothing behind.
      if (size.width !== truth.width || size.height !== truth.height) throw new SampleError('mismatch');
    });
  }

  /**
   * Make a project from a chosen video: check it plays, store it once by hash, then save the
   * project. `setup` can adjust the new project before it is saved (a sample's scale and axes);
   * `check` can refuse the video by throwing, after it is probed and before anything is stored.
   */
  async createFromFile(
    file: File,
    onProgress?: (fraction: number) => void,
    setup?: (p: Project) => Project,
    check?: (size: { width: number; height: number }) => void,
  ): Promise<string> {
    const media = this.media;
    if (!media) throw new Error(this.mediaProblem);
    const probe = await probeVideo(file);
    check?.(probe);
    void requestPersistence();
    const name = file.name;
    const sha256 = await this.guard(t('home.newProject'), () => media.put(file, onProgress));
    const now = new Date().toISOString();
    const fresh = newProject(crypto.randomUUID(), {
      name, bytes: file.size, mimeType: file.type || 'video/mp4', durationS: probe.durationS, sha256, width: probe.width, height: probe.height,
    }, now);
    const project = setup ? setup(fresh) : fresh;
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

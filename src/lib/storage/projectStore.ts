/** IndexedDB store for project records (analysis data and thumbnails). Media lives in OPFS. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { migrateProject } from '../project/schema';
import type { ProjectRecord } from './rules';

interface KinematDB extends DBSchema {
  projects: { key: string; value: ProjectRecord };
}

const DB_NAME = 'kinemat';
const DB_VERSION = 1;

export interface ProjectStore {
  all(): Promise<ProjectRecord[]>;
  get(id: string): Promise<ProjectRecord | undefined>;
  put(record: ProjectRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

export async function openProjectStore(): Promise<ProjectStore> {
  const db: IDBPDatabase<KinematDB> = await openDB<KinematDB>(DB_NAME, DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('projects')) {
        database.createObjectStore('projects', { keyPath: 'project.id' });
      }
    },
  });
  const load = (r: ProjectRecord): ProjectRecord => ({ ...r, project: migrateProject(r.project) });
  return {
    async all() {
      const rows = await db.getAll('projects');
      const out: ProjectRecord[] = [];
      for (const r of rows) {
        try {
          out.push(load(r));
        } catch (err) {
          // A damaged record must not hide every other project. It stays stored, untouched.
          console.warn('[kinemat] skipped an unreadable project record', err);
        }
      }
      return out;
    },
    async get(id) {
      const r = await db.get('projects', id);
      return r ? load(r) : undefined;
    },
    async put(record) {
      await db.put('projects', record);
    },
    async remove(id) {
      await db.delete('projects', id);
    },
  };
}

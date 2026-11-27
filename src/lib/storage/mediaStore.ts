/**
 * Media files in the Origin Private File System (OPFS), one file per distinct video, named by the
 * SHA-256 of its bytes. Projects refer to media by hash, so duplicates and sample copies share it.
 * Files are streamed in and out; a whole video is never held in memory (hard rule 6).
 */
import { sha256OfStream } from './sha256';

export class StorageUnsupportedError extends Error {}

export interface MediaStore {
  /** Store a file (if not already stored) and return its hash. */
  put(file: File, onProgress?: (fraction: number) => void): Promise<string>;
  get(hash: string): Promise<File>;
  has(hash: string): Promise<boolean>;
  remove(hash: string): Promise<void>;
  list(): Promise<string[]>;
}

const HASH = /^[0-9a-f]{64}$/;

export async function openMediaStore(): Promise<MediaStore> {
  if (!navigator.storage?.getDirectory) {
    throw new StorageUnsupportedError('This browser cannot store videos for offline use. Try Chrome, Edge, Firefox or Safari 16 or later.');
  }
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle('media', { create: true });

  const fileHandle = async (hash: string, create = false) => {
    if (!HASH.test(hash)) throw new Error('Invalid media hash');
    return dir.getFileHandle(hash, { create });
  };
  const exists = async (hash: string) => {
    try {
      await fileHandle(hash);
      return true;
    } catch {
      return false;
    }
  };

  return {
    async put(file, onProgress) {
      const total = Math.max(1, file.size);
      // Pass 1: hash, streaming. Pass 2: copy, streaming. Two reads of the file beat holding it in memory.
      const hash = await sha256OfStream(file.stream(), (n) => onProgress?.(0.5 * (n / total)));
      if (await exists(hash)) {
        const stored = await (await fileHandle(hash)).getFile();
        if (stored.size === file.size) {
          onProgress?.(1);
          return hash;
        }
      }
      const handle = await fileHandle(hash, true);
      if (!('createWritable' in handle)) {
        throw new StorageUnsupportedError('This browser cannot save videos yet. Update it, or try Chrome or Edge.');
      }
      try {
        const writable = await handle.createWritable();
        let written = 0;
        const counter = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            written += chunk.length;
            onProgress?.(0.5 + 0.5 * (written / total));
            controller.enqueue(chunk);
          },
        });
        await file.stream().pipeThrough(counter).pipeTo(writable);
      } catch (err) {
        await dir.removeEntry(hash).catch(() => undefined);
        throw err;
      }
      return hash;
    },
    async get(hash) {
      return (await fileHandle(hash)).getFile();
    },
    has: exists,
    async remove(hash) {
      if (!HASH.test(hash)) return;
      await dir.removeEntry(hash).catch(() => undefined);
    },
    async list() {
      const names: string[] = [];
      for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) {
        if (HASH.test(name)) names.push(name);
      }
      return names;
    },
  };
}

/** True for the error browsers raise when storage is full. */
export function isQuotaError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22);
}

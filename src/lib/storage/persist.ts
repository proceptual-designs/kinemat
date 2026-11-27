/** Persistent storage and quota (FR-MED-06). Site data is best effort unless the browser agrees
 *  to keep it; we ask when the first project is created, so any prompt has a clear reason. */

export interface StorageInfo {
  used: number;
  quota: number;
  persisted: boolean;
}

export async function storageInfo(timeoutMs = 3000): Promise<StorageInfo | null> {
  if (!navigator.storage?.estimate) return null;
  const query = Promise.all([
    navigator.storage.estimate(),
    navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
  ]).then(([est, persisted]) => (est.quota ? { used: est.usage ?? 0, quota: est.quota, persisted } : null));
  // Some browsers never answer; show "not available" rather than waiting forever.
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
  try {
    return await Promise.race([query, timeout]);
  } catch {
    return null;
  }
}

/** Ask once for persistent storage. Returns whether storage is now persistent. */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (navigator.storage.persisted && (await navigator.storage.persisted())) return true;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** The storage meter turns to a warning at 80 % of the quota. */
export const NEARLY_FULL = 0.8;

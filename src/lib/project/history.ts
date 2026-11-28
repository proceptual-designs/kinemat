/**
 * Undo and redo (FR-PRJ-03, UX-06): at least 50 steps covering marks, calibration, axes and clip.
 *
 * Entries are snapshots of the editable parts of a project, taken before each change. Rapid
 * changes with the same key (one drag of a handle, a held nudge button) merge into one entry, so
 * one undo takes back one gesture. History lives for the session only; it is not saved
 * (step 1 decision: after a reload the project comes back exactly, with empty undo and redo).
 */

interface Entry<T> {
  state: T;
  /** What the change was, for "Undid: …" messages. */
  label: string;
  key?: string;
  at: number;
}

/** Changes with the same key closer together than this (ms) are one gesture. */
export const MERGE_MS = 1500;

export class History<T> {
  private past: Entry<T>[] = [];
  private future: Entry<T>[] = [];
  /** After an undo or redo, the next change always starts a new entry. */
  private sealed = true;

  constructor(readonly limit = 100) {
    if (limit < 50) throw new Error('History must keep at least 50 steps (FR-PRJ-03).');
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  /** Label of the change the next undo would take back. */
  get undoLabel(): string | null {
    return this.past.at(-1)?.label ?? null;
  }
  get redoLabel(): string | null {
    return this.future.at(-1)?.label ?? null;
  }

  /** Call before changing: `before` is the state the change starts from. */
  record(before: T, label: string, opts: { key?: string; now?: number } = {}): void {
    const now = opts.now ?? Date.now();
    const top = this.past.at(-1);
    if (!this.sealed && opts.key !== undefined && top && top.key === opts.key && now - top.at < MERGE_MS) {
      top.at = now; // same gesture: keep the state from before it began
    } else {
      this.past.push({ state: before, label, key: opts.key, at: now });
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
    this.sealed = false;
  }

  /** Take back the last change. Returns the state to restore and what was undone. */
  undo(current: T): { state: T; label: string } | null {
    const e = this.past.pop();
    if (!e) return null;
    this.future.push({ state: current, label: e.label, at: 0 });
    this.sealed = true;
    return { state: e.state, label: e.label };
  }

  redo(current: T): { state: T; label: string } | null {
    const e = this.future.pop();
    if (!e) return null;
    this.past.push({ state: current, label: e.label, at: 0 });
    this.sealed = true;
    return { state: e.state, label: e.label };
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.sealed = true;
  }
}

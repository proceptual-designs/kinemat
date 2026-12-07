/**
 * The notice at the end of an autotrack run (FR-TRK-09): what it marked, where it stopped and why,
 * and what to do next, in one short paragraph. Gaps and marks to check name the Track step's own
 * buttons (Go to gap, Check), which stay on screen after the notice has gone.
 */
import { t } from '../i18n';
import type { RunEnd } from './run';

export interface RunSummary {
  /** Marks the run placed. */
  marked: number;
  /** First and last frame it marked. */
  span: [number, number];
  /** How each pass ended, and on which frame. */
  ends: { end: RunEnd; frame: number }[];
  /** Frames in the span with no mark after the run. */
  gaps: number;
  /** Marks to check on the track after the run (what the Check button visits). */
  toCheck: number;
  /** The student stopped it (or changed something). */
  stopped: boolean;
  /** It failed with this message. */
  failed?: string;
}

export function runSummary(s: RunSummary): string {
  const n = s.marked;
  const parts = [
    s.failed ? t('auto.failed', { n, message: s.failed }) : s.stopped ? t('auto.stopped', { n }) : n ? t('auto.done', { n, a: s.span[0], b: s.span[1] }) : t('auto.none'),
  ];
  // A stopped run (Stop, an undo, an edit) may have lost its marks since: say only how far it got.
  if (!s.stopped && !s.failed) {
    for (const r of s.ends) if (r.end === 'mark') parts.push(t('auto.atMark', { f: r.frame }));
    const lost = s.ends.filter((r) => r.end === 'lost' || r.end === 'ambiguous');
    for (const r of lost) parts.push(t(r.end === 'ambiguous' ? 'auto.ambiguous' : 'auto.lost', { f: r.frame }));
    // What to do next, once (a run can stop both ways).
    if (lost.length) parts.push(t(lost.length === 1 ? 'auto.carryOn' : 'auto.carryOnMany'));
    if (n && s.gaps) parts.push(s.gaps === 1 ? t('auto.gapOne') : t('auto.gapMany', { g: s.gaps }));
  }
  if (s.toCheck) parts.push(s.toCheck === 1 ? t('auto.checkOneNext') : t('auto.checkManyNext', { c: s.toCheck }));
  return parts.join(' ');
}

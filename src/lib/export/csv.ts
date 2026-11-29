/**
 * Table export (FR-EXP-01, -02): CSV (UTF-8, comma or tab) with a header row and a units row, and
 * the same as tab-separated text for the clipboard, which pastes into a spreadsheet one value per
 * cell. Values keep full precision (up to 10 significant figures); missing values are empty cells.
 */
import { tooSmallOrBig } from '../analysis/format';
import { COLUMN_DIMS, unitText, type ColumnId, type TrackTable } from '../analysis/columns';

export interface NamedTable {
  name: string;
  table: TrackTable;
}

function cell(v: string, sep: string): string {
  return /["\r\n]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Ten significant figures; very large or small values as 1.5e-7, which spreadsheets read (never × 10). */
const num = (v: number) => {
  if (!Number.isFinite(v)) return '';
  const r = Number(v.toPrecision(10));
  return tooSmallOrBig(r) ? r.toExponential() : String(r);
};

/**
 * Rows: one per clip step. Columns: frame, t, then each chosen column for each track. With more
 * than one track the headers name the track ("x ball").
 */
export function tableRows(tables: NamedTable[], columns: ColumnId[]): string[][] {
  const first = tables[0]?.table;
  if (!first) return [];
  const cols = columns.filter((c) => c !== 't');
  const many = tables.length > 1;
  const header = ['frame', 't'];
  const units = ['', 's'];
  for (const { name, table } of tables) {
    for (const c of cols) {
      header.push(many ? `${c} ${name}` : c);
      units.push(unitText(COLUMN_DIMS[c], table.unit));
    }
  }
  const rows = first.frames.map((f, i) => {
    const r = [String(f), num(first.cols.t[i]!)];
    for (const { table } of tables) for (const c of cols) r.push(num(table.cols[c][i]!));
    return r;
  });
  return [header, units, ...rows];
}

/** CSV text. A byte-order mark is added so spreadsheet programs read the units (m/s²) as UTF-8. */
export function toCsv(rows: string[][], sep: ',' | '\t'): string {
  return '﻿' + rows.map((r) => r.map((v) => cell(v, sep)).join(sep)).join('\r\n') + '\r\n';
}

/** Tab-separated text for the clipboard (no byte-order mark). */
export function toClipboardText(rows: string[][]): string {
  return rows.map((r) => r.map((v) => v.replace(/[\t\r\n]/g, ' ')).join('\t')).join('\n') + '\n';
}

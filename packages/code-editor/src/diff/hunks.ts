/**
 * Hunks: a file's base→current text as the Changes sheet's hunks (a PR patch's `@@` windows).
 *
 * Pure. The line diff itself is the ONE `diffLines` (rows.ts); this only windows its rows into hunks with a
 * few lines of context. The row and hunk shapes are structurally the knowledge-graph view's
 * `WorkingChangeRow` / `WorkingChangeHunk`, so a host hands them over unchanged.
 */
import { diffLines, diffStat, type DiffRow } from './rows';

export interface HunkRow { kind: 'context' | 'add' | 'del'; text: string }
export interface Hunk { header: string; rows: readonly HunkRow[] }

export const HUNK_CONTEXT_LINES = 3;
/** `diffLines` is O(n·m); past this many lines a side is not diffed in the browser. */
export const MAX_DIFFABLE_LINES = 4000;

export interface ChangeDiff {
  hunks: Hunk[];
  added: number;
  removed: number;
}

const lineCount = (text: string | null): number => (text ? text.split('\n').length : 0);

/** True when either side is too large to diff cheaply (the caller reports and degrades). */
export function tooLargeToDiff(base: string | null, current: string | null): boolean {
  return lineCount(base) + lineCount(current) > MAX_DIFFABLE_LINES;
}

function toRow(row: DiffRow): HunkRow {
  return { kind: row.op === 'add' ? 'add' : row.op === 'remove' ? 'del' : 'context', text: row.text };
}

/** `@@ -a,b +c,d @@` for the rows of one hunk. */
function hunkHeader(rows: readonly DiffRow[]): string {
  const olds = rows.filter((r) => r.oldLine != null);
  const news = rows.filter((r) => r.newLine != null);
  const oldStart = olds[0]?.oldLine ?? 0;
  const newStart = news[0]?.newLine ?? 0;
  return `@@ -${oldStart},${olds.length} +${newStart},${news.length} @@`;
}

/**
 * Diff `base` → `current` (null = the file does not exist on that side: a created file is
 * all additions, a deleted one all removals).
 */
export function diffToHunks(base: string | null, current: string | null, context = HUNK_CONTEXT_LINES): ChangeDiff {
  const rows = diffLines(base ?? '', current ?? '');
  const stat = diffStat(rows);
  const keep = new Array<boolean>(rows.length).fill(false);
  rows.forEach((row, i) => {
    if (row.op === 'equal') return;
    for (let k = Math.max(0, i - context); k <= Math.min(rows.length - 1, i + context); k++) keep[k] = true;
  });

  const hunks: Hunk[] = [];
  let i = 0;
  while (i < rows.length) {
    if (!keep[i]) { i++; continue; }
    let j = i;
    while (j < rows.length && keep[j]) j++;
    const slice = rows.slice(i, j);
    hunks.push({ header: hunkHeader(slice), rows: slice.map(toRow) });
    i = j;
  }
  return { hunks, added: stat.added, removed: stat.removed };
}

/**
 * Diff rows: `oldText` → `newText` as an ordered list of equal / added / removed lines with their line numbers in each
 * text, from the ONE line diff (`lineDiff.ts`). A unified view renders the rows directly; a side-by-side view pairs
 * removed+added runs (`sideBySide`). Used by the light diff view and the change hunks.
 */

import { diffOpsOrReplace, toLines, type DiffOp } from './lineDiff';

export type { DiffOp };

export interface DiffRow {
  op: DiffOp;
  /** Line text. */
  text: string;
  /** 1-based line number in the OLD text (null for added lines). */
  oldLine: number | null;
  /** 1-based line number in the NEW text (null for removed lines). */
  newLine: number | null;
}

/**
 * Diff `oldText` → `newText` at line granularity. Rows come back in display order. Two texts too large to compare
 * read as every old line removed and every new line added.
 */
export function diffLines(oldText: string, newText: string): DiffRow[] {
  const a = toLines(oldText);
  const b = toLines(newText);
  return diffOpsOrReplace(a, b).map((o) => ({
    op: o.op,
    text: o.op === 'add' ? b[o.newIndex!]! : a[o.oldIndex!]!,
    oldLine: o.oldIndex === null ? null : o.oldIndex + 1,
    newLine: o.newIndex === null ? null : o.newIndex + 1,
  }));
}

export interface DiffStat { added: number; removed: number; unchanged: number }

/** Count added / removed / unchanged lines for a summary chip. */
export function diffStat(rows: readonly DiffRow[]): DiffStat {
  let added = 0, removed = 0, unchanged = 0;
  for (const r of rows) {
    if (r.op === 'add') added++;
    else if (r.op === 'remove') removed++;
    else unchanged++;
  }
  return { added, removed, unchanged };
}

export interface SideBySideRow {
  left: { text: string; line: number } | null;
  right: { text: string; line: number } | null;
  changed: boolean;
}

/**
 * Fold the unified rows into aligned left/right pairs for a side-by-side view:
 * a run of removals is zipped against the following run of additions so edits sit
 * on the same visual row.
 */
export function sideBySide(rows: readonly DiffRow[]): SideBySideRow[] {
  const out: SideBySideRow[] = [];
  let k = 0;
  while (k < rows.length) {
    const r = rows[k]!;
    if (r.op === 'equal') {
      out.push({ left: { text: r.text, line: r.oldLine! }, right: { text: r.text, line: r.newLine! }, changed: false });
      k++;
      continue;
    }
    // Gather a contiguous run of removes then adds.
    const removes: DiffRow[] = [];
    const adds: DiffRow[] = [];
    while (k < rows.length && rows[k]!.op === 'remove') removes.push(rows[k++]!);
    while (k < rows.length && rows[k]!.op === 'add') adds.push(rows[k++]!);
    const max = Math.max(removes.length, adds.length);
    for (let x = 0; x < max; x++) {
      const l = removes[x];
      const rr = adds[x];
      out.push({
        left: l ? { text: l.text, line: l.oldLine! } : null,
        right: rr ? { text: rr.text, line: rr.newLine! } : null,
        changed: true,
      });
    }
  }
  return out;
}

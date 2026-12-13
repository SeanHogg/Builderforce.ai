/**
 * THE line diff (AE-G060): one longest-common-subsequence over whole lines, from which every other view of a change is
 * derived: the kept lines a code pane marks (`marks.ts`), the rows a prompt history shows (`rows.ts`), the patch text a
 * run report carries (`unified.ts`) and the hunks a change sheet lists (`hunks.ts`). It replaces the four copies the
 * knowledge-graph view, the prompt history, the run report and the change sheet each kept. Pure.
 *
 * The common head and tail are matched without a table (most edits are a small change in the middle), and the middle's
 * table is a typed array. A pair too large to tabulate answers `null`: each caller says what it does instead, so a
 * vendored bundle never stalls the page.
 */

/** Past this many table cells two versions are not compared (a vendored bundle, a generated file). */
export const MAX_CELLS = 4_000_000;

export type DiffOp = 'equal' | 'add' | 'remove';

/** One step of the diff: the line's index in the old side (`null` for an added line) and in the new side (`null` for a removed one). */
export interface LineOp { op: DiffOp; oldIndex: number | null; newIndex: number | null }

const equal = (i: number, j: number): LineOp => ({ op: 'equal', oldIndex: i, newIndex: j });
const remove = (i: number): LineOp => ({ op: 'remove', oldIndex: i, newIndex: null });
const add = (j: number): LineOp => ({ op: 'add', oldIndex: null, newIndex: j });

/** The ordered edit script turning `oldLines` into `newLines` (removals before additions within a change); `null` when too large to compare. */
export function diffOps(oldLines: readonly string[], newLines: readonly string[]): LineOp[] | null {
    let head = 0;
    while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) head++;
    let tailOld = oldLines.length, tailNew = newLines.length;
    while (tailOld > head && tailNew > head && oldLines[tailOld - 1] === newLines[tailNew - 1]) { tailOld--; tailNew--; }
    const m = tailOld - head, n = tailNew - head;
    if (m > 0 && n > 0 && (m + 1) * (n + 1) > MAX_CELLS) return null;

    const ops: LineOp[] = [];
    for (let k = 0; k < head; k++) ops.push(equal(k, k));
    if (m === 0 || n === 0) {
        for (let i = 0; i < m; i++) ops.push(remove(head + i));
        for (let j = 0; j < n; j++) ops.push(add(head + j));
    } else {
        const width = n + 1;
        const table = new Uint32Array((m + 1) * width);
        for (let i = m - 1; i >= 0; i--) {
            for (let j = n - 1; j >= 0; j--) {
                table[i * width + j] = oldLines[head + i] === newLines[head + j]
                    ? table[(i + 1) * width + j + 1]! + 1
                    : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
            }
        }
        let i = 0, j = 0;
        while (i < m && j < n) {
            if (oldLines[head + i] === newLines[head + j]) { ops.push(equal(head + i, head + j)); i++; j++; }
            else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) { ops.push(remove(head + i)); i++; }
            else { ops.push(add(head + j)); j++; }
        }
        while (i < m) { ops.push(remove(head + i)); i++; }
        while (j < n) { ops.push(add(head + j)); j++; }
    }
    for (let k = 0; k < oldLines.length - tailOld; k++) ops.push(equal(tailOld + k, tailNew + k));
    return ops;
}

/**
 * The ops with the too-large case answered: every old line removed, then every new line added (nothing is claimed
 * common). For the callers that must show a change however large (`rows.ts`).
 */
export function diffOpsOrReplace(oldLines: readonly string[], newLines: readonly string[]): LineOp[] {
    return diffOps(oldLines, newLines) ?? [...oldLines.map((_, i) => remove(i)), ...newLines.map((_, j) => add(j))];
}

/** Which lines of `mine` the other version also has, in order (the LCS); `null` when the two are too large to compare. */
export function keptLines(mine: readonly string[], theirs: readonly string[]): boolean[] | null {
    const ops = diffOps(mine, theirs);
    if (!ops) return null;
    const kept = new Array<boolean>(mine.length).fill(false);
    for (const op of ops) if (op.op === 'equal' && op.oldIndex !== null) kept[op.oldIndex] = true;
    return kept;
}

/** A text as lines, without a trailing empty element for a final newline; `\r\n` and `\r` read as `\n`. */
export function toLines(text: string): string[] {
    if (text === '') return [];
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    return lines;
}

/**
 * THE line diff: one longest-common-subsequence over whole lines; rows, unified patch text, hunks and code marks are thin
 * derivations of it. A pair too large to tabulate answers `null` and each caller says what it does instead, so a vendored
 * bundle never stalls the page. Pure.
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
        for (; i < m; i++) ops.push(remove(head + i));
        for (; j < n; j++) ops.push(add(head + j));
    }
    for (let k = 0; k < oldLines.length - tailOld; k++) ops.push(equal(tailOld + k, tailNew + k));
    return ops;
}

/** The ops with the too-large case answered: every old line removed, then every new line added (nothing is claimed common). */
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

/** What a read of source answers: the lines from `startLine` (1-based), and whether the host cut the range short. */
export interface SourceText { startLine: number; lines: string[]; truncated: boolean }

/** The shown version's lines (1-based, in its own numbering) that the other version lacks. */
export interface CodeMarks { added: ReadonlySet<number>; removed: ReadonlySet<number> }

/** The marks of the shown version against the other: After marks what is added, Before what is removed. `null` when too large to compare. */
export function markLines(side: 'before' | 'after', shown: SourceText, other: SourceText): CodeMarks | null {
    const kept = keptLines(shown.lines, other.lines);
    if (!kept) return null;
    const unmatched = new Set<number>();
    kept.forEach((k, i) => { if (!k) unmatched.add(shown.startLine + i); });
    const none = new Set<number>();
    return side === 'after' ? { added: unmatched, removed: none } : { added: none, removed: unmatched };
}

/** A line of `oldText` → `newText`: equal / added / removed, with its 1-based number in the OLD text (null when added) and the NEW (null when removed). */
export interface DiffRow { op: DiffOp; text: string; oldLine: number | null; newLine: number | null }

/** Diff `oldText` → `newText` at line granularity, in display order. Two texts too large to compare read as every old line removed and every new line added. */
export function diffLines(oldText: string, newText: string): DiffRow[] {
    const a = toLines(oldText), b = toLines(newText);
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
    const stat = { added: 0, removed: 0, unchanged: 0 };
    for (const r of rows) { if (r.op === 'add') stat.added++; else if (r.op === 'remove') stat.removed++; else stat.unchanged++; }
    return stat;
}

export interface SideBySideRow { left: { text: string; line: number } | null; right: { text: string; line: number } | null; changed: boolean }

/** Fold the rows into aligned left/right pairs: a run of removals is zipped against the following run of additions, so edits sit on the same visual row. */
export function sideBySide(rows: readonly DiffRow[]): SideBySideRow[] {
    const out: SideBySideRow[] = [];
    let k = 0;
    while (k < rows.length) {
        const r = rows[k]!;
        if (r.op === 'equal') { out.push({ left: { text: r.text, line: r.oldLine! }, right: { text: r.text, line: r.newLine! }, changed: false }); k++; continue; }
        const removes: DiffRow[] = [], adds: DiffRow[] = [];
        while (k < rows.length && rows[k]!.op === 'remove') removes.push(rows[k++]!);
        while (k < rows.length && rows[k]!.op === 'add') adds.push(rows[k++]!);
        for (let x = 0; x < Math.max(removes.length, adds.length); x++) {
            const l = removes[x], rr = adds[x];
            out.push({ left: l ? { text: l.text, line: l.oldLine! } : null, right: rr ? { text: rr.text, line: rr.newLine! } : null, changed: true });
        }
    }
    return out;
}

const MAX_DIFF_LINES = 1200; // a run report stays paste-able: past this a modified file shows its new content.
const CONTEXT = 3; // unchanged lines of context kept around each change.

export type DiffLine = { tag: ' ' | '-' | '+'; text: string };

/** The edit script as `-`/`+`/` ` tagged lines. */
export function taggedLines(a: string[], b: string[]): DiffLine[] {
    return diffOpsOrReplace(a, b).map((o) => ({ tag: o.op === 'equal' ? ' ' : o.op === 'add' ? '+' : '-', text: o.op === 'add' ? b[o.newIndex!]! : a[o.oldIndex!]! }));
}

/** The runs `[from, to)` of rows within `context` rows of a change (`kept`), and the gaps between them: how both a patch and a hunk list window a diff. */
function windows(changed: readonly boolean[], context: number): { from: number; to: number; kept: boolean }[] {
    const keep = changed.map((_, i) => changed.slice(Math.max(0, i - context), i + context + 1).some(Boolean));
    const out: { from: number; to: number; kept: boolean }[] = [];
    for (let i = 0; i < keep.length;) {
        let j = i;
        while (j < keep.length && keep[j] === keep[i]) j++;
        out.push({ from: i, to: j, kept: keep[i]! });
        i = j;
    }
    return out;
}

/** Collapse runs of more than 2*CONTEXT unchanged lines into a `@@ … N unchanged lines … @@` marker. */
export function collapseContext(lines: DiffLine[]): string[] {
    return windows(lines.map((l) => l.tag !== ' '), CONTEXT).flatMap(({ from, to, kept }) => (
        kept ? lines.slice(from, to).map((l) => l.tag + l.text) : [`@@ … ${to - from} unchanged line${to - from === 1 ? '' : 's'} … @@`]
    ));
}

/** A git-style unified diff for one file change, as a fenced `diff` block for a markdown report; a side too large to diff cheaply shows the new content. */
export function unifiedDiff(path: string, change: 'created' | 'modified' | 'deleted', base: string | null, current: string | null): string {
    const header = `### ${change.toUpperCase()} ${path}`;
    const fence = (body: string) => `${header}\n\`\`\`diff\n${body}\n\`\`\``;
    if (change === 'created' || base == null) return fence((current ?? '').split('\n').map((l) => '+' + l).join('\n'));
    if (change === 'deleted' || current == null) return fence(base.split('\n').map((l) => '-' + l).join('\n'));
    const a = base.split('\n'), b = current.split('\n');
    if (a.length + b.length > MAX_DIFF_LINES) return `${header}\n(file too large for an inline diff — new content)\n\`\`\`\n${current}\n\`\`\``;
    return fence(collapseContext(taggedLines(a, b)).join('\n'));
}

/** A file's base → current as a change sheet's `@@` windows. */
export interface HunkRow { kind: 'context' | 'add' | 'del'; text: string }
export interface Hunk { header: string; rows: readonly HunkRow[] }

export const HUNK_CONTEXT_LINES = 3;
/** The line diff is O(n·m); past this many lines a side is not diffed in the browser. */
export const MAX_DIFFABLE_LINES = 4000;

export interface ChangeDiff { hunks: Hunk[]; added: number; removed: number }

const lineCount = (text: string | null): number => (text ? text.split('\n').length : 0);

/** True when either side is too large to diff cheaply (the caller reports and degrades). */
export const tooLargeToDiff = (base: string | null, current: string | null): boolean => lineCount(base) + lineCount(current) > MAX_DIFFABLE_LINES;

/** Diff `base` → `current` (null = the file does not exist on that side: a created file is all additions, a deleted one all removals). */
export function diffToHunks(base: string | null, current: string | null, context = HUNK_CONTEXT_LINES): ChangeDiff {
    const rows = diffLines(base ?? '', current ?? '');
    const { added, removed } = diffStat(rows);
    const hunks = windows(rows.map((r) => r.op !== 'equal'), context).filter((w) => w.kept).map(({ from, to }): Hunk => {
        const slice = rows.slice(from, to);
        const olds = slice.filter((r) => r.oldLine != null), news = slice.filter((r) => r.newLine != null);
        return {
            header: `@@ -${olds[0]?.oldLine ?? 0},${olds.length} +${news[0]?.newLine ?? 0},${news.length} @@`,
            rows: slice.map((r) => ({ kind: r.op === 'add' ? 'add' : r.op === 'remove' ? 'del' : 'context', text: r.text })),
        };
    });
    return { hunks, added, removed };
}

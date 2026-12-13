/** The reader's geometry, pure: every row is one height, so a row index is an offset and scrolling works in rows that map back to source lines. */

/** One code row's height (px). */
export const ROW_PX = 18;

/** Where the reading line sits in a following panel (fraction of its height): the line the stage follows. */
export const READING_AT = 0.3;

/** Scroll offset (px) that brings `line` to the reading line of a panel `viewPx` tall (the top when `viewPx` is 0) whose first rendered line is `firstLine`. */
export function scrollTopForLine(line: number, firstLine: number, rowPx: number, viewPx = 0): number {
    if (!(rowPx > 0) || !(line >= firstLine)) return 0;
    return Math.max(0, (line - firstLine) * rowPx - viewPx * READING_AT);
}

/** The source line on the reading line of a panel `viewPx` tall scrolled to `scrollTop` (the top line when `viewPx` is 0). */
export function readingLineAt(scrollTop: number, viewPx: number, firstLine: number, rowPx: number): number {
    return rowPx > 0 ? firstLine + Math.floor((scrollTop + viewPx * READING_AT) / rowPx) : firstLine;
}

/** A code row: a source line, or the lens line above the definition of `lens`. */
export type Row = { line: number } | { lens: string };

export interface CodeRows {
    rows: Row[];
    /** The row of source `line`: its lens row when it has one (a jump to a definition shows its lens); clamped. */
    rowOfLine(line: number): number;
    /** The source line of row `row` (a lens row: the definition below it); clamped. */
    lineAtRow(row: number): number;
}

/** The rows of `count` source lines from `first`, a lens row above each line in `lens`. */
export function codeRows(count: number, first: number, lens: ReadonlyMap<number, { ref: string }> | null | undefined): CodeRows {
    const rows: Row[] = [];
    const rowOf = new Int32Array(Math.max(count, 0));
    for (let n = 0; n < count; n++) {
        const line = first + n, l = lens?.get(line);
        rowOf[n] = rows.length;
        if (l) rows.push({ lens: l.ref });
        rows.push({ line });
    }
    return {
        rows,
        rowOfLine: (line) => count > 0 ? rowOf[Math.min(Math.max(line - first, 0), count - 1)]! : 0,
        lineAtRow: (row) => {
            const i = Math.min(Math.max(row, 0), rows.length - 1);
            const at = rows[i];
            return !at ? first : 'line' in at ? at.line : (rows[i + 1] as { line: number }).line;
        },
    };
}

/** Rendered as plain rows up to this many lines; past it the panel is virtualized. */
export const VIRTUAL_AFTER = 200;
const OVERSCAN = 8;

/** The rows `[from, to)` a panel of `viewRows` rows renders at `scrollTop` (px) with rows `rowPx` tall; every row up to `VIRTUAL_AFTER` rows. */
export function visibleWindow(total: number, scrollTop: number, rowPx: number, viewRows: number): { from: number; to: number } {
    if (total <= VIRTUAL_AFTER) return { from: 0, to: total };
    const first = Math.max(0, Math.floor(scrollTop / rowPx) - OVERSCAN);
    return { from: first, to: Math.min(total, first + viewRows + 2 * OVERSCAN) };
}

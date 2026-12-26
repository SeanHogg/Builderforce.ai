/** efficiency/intervals.ts — time intervals that may overlap, read as the time they cover. Pure; linear after one sort. */

export interface Interval {
    start: number;
    end: number;
}

/** The time the intervals cover, as disjoint intervals in order. Intervals that overlap or touch are joined. */
export function unionOf(intervals: readonly Interval[]): Interval[] {
    const union: Interval[] = [];
    for (const { start, end } of [...intervals].sort((a, b) => a.start - b.start)) {
        const last = union.at(-1);
        if (last && start <= last.end) last.end = Math.max(last.end, end);
        else union.push({ start, end });
    }
    return union;
}

/** The length of a union ({@link unionOf}), each instant once. */
export const lengthOf = (union: readonly Interval[]): number => union.reduce((sum, { start, end }) => sum + end - start, 0);

/** Whether the first union holds all of the second. */
export function holds(outer: readonly Interval[], inner: readonly Interval[]): boolean {
    let at = 0;
    return inner.every(({ start, end }) => {
        while (at < outer.length && outer[at]!.end < end) at += 1;
        return at < outer.length && outer[at]!.start <= start;
    });
}

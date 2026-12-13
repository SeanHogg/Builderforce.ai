/**
 * The code pane's diff (PRD 43 Part C8): which lines of the shown version the other version does not have. The kept
 * lines come from the ONE line diff (`lineDiff.ts`), so a moved or edited block reads as removed there and added here,
 * and an untouched line is never marked. Pure.
 */

import { keptLines } from './lineDiff';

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

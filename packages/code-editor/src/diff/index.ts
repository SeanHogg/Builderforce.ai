/** The ONE line diff and the views derived from it (AE-G060): ops, kept lines and marks, rows, unified patch text, hunks. */
export { MAX_CELLS, diffOps, diffOpsOrReplace, keptLines, toLines, type DiffOp, type LineOp } from './lineDiff';
export { markLines, type CodeMarks, type SourceText } from './codeDiff';
export { diffLines, diffStat, sideBySide, type DiffRow, type DiffStat, type SideBySideRow } from './rows';
export { collapseContext, taggedLines, unifiedDiff, type DiffLine } from './unified';
export { HUNK_CONTEXT_LINES, MAX_DIFFABLE_LINES, diffToHunks, tooLargeToDiff, type ChangeDiff, type Hunk, type HunkRow } from './hunks';

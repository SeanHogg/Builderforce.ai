/** codeSizeDelta.ts — the signed change between two {@link CodeSizeSummary} values. Pure. */

import type { CodeSizeSummary } from './codeSize.js';

export interface CodeSizeDelta {
  codeLines: number;
  testCodeLines: number;
  godFiles: number;
  files: number;
  /** Change of `codeLines` in percent, one decimal (0 when `before` has no code lines). */
  percent: number;
}

export function diffCodeSize(before: CodeSizeSummary, after: CodeSizeSummary): CodeSizeDelta {
  const codeLines = after.codeLines - before.codeLines;
  return {
    codeLines,
    testCodeLines: after.testCodeLines - before.testCodeLines,
    godFiles: after.godFiles - before.godFiles,
    files: after.files - before.files,
    percent: before.codeLines === 0 ? 0 : Math.round((codeLines / before.codeLines) * 1000) / 10,
  };
}

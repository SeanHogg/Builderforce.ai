import { describe, expect, it } from 'vitest';
import type { CodeSizeSummary } from './codeSize.js';
import { diffCodeSize } from './codeSizeDelta.js';

const sum = (over: Partial<CodeSizeSummary>): CodeSizeSummary => ({
  files: 10, physicalLines: 0, codeLines: 1000, testCodeLines: 500, godFiles: 3, largest: [], byTopDir: {}, ...over,
});

describe('diffCodeSize', () => {
  it('gives signed deltas and a one-decimal percent', () => {
    const d = diffCodeSize(sum({}), sum({ codeLines: 997, testCodeLines: 520, godFiles: 2, files: 11 }));
    expect(d).toEqual({ codeLines: -3, testCodeLines: 20, godFiles: -1, files: 1, percent: -0.3 });
  });

  it('percent is 0 when the baseline has no code', () => {
    expect(diffCodeSize(sum({ codeLines: 0 }), sum({ codeLines: 5 })).percent).toBe(0);
  });
});

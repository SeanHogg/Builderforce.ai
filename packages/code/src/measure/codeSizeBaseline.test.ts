import { describe, expect, it } from 'vitest';
import { parseCodeSizeBaseline } from './codeSizeBaseline.js';

const base = { measuredAt: '2026-12-05', commit: '41c041b2b', summary: { files: 3, codeLines: 10, testCodeLines: 4, godFiles: 1 } };

describe('parseCodeSizeBaseline', () => {
  it('reads a bare-count baseline and defaults the optional parts', () => {
    expect(parseCodeSizeBaseline(JSON.stringify(base))).toEqual({
      measuredAt: '2026-12-05', commit: '41c041b2b',
      summary: { files: 3, physicalLines: 0, codeLines: 10, testCodeLines: 4, godFiles: 1, largest: [], byTopDir: {} },
    });
  });
  it('is null for non-JSON, a missing summary or a non-count', () => {
    expect(parseCodeSizeBaseline('nope')).toBeNull();
    expect(parseCodeSizeBaseline('{}')).toBeNull();
    expect(parseCodeSizeBaseline(JSON.stringify({ ...base, summary: { ...base.summary, codeLines: 'x' } }))).toBeNull();
  });
});

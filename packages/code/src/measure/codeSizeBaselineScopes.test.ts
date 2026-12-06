import { describe, expect, it } from 'vitest';
import { parseCodeSizeBaseline } from './codeSizeBaseline.js';

const base = { measuredAt: '2026-12-05', commit: '41c041b2b', summary: { files: 3, codeLines: 10, testCodeLines: 4, godFiles: 1 } };
const scope = { name: 'billing', include: ['api/src/domain/tenant/**'], productionLines: 9740, testLines: 3681, godFiles: 8 };

describe('parseCodeSizeBaseline scopes', () => {
  it('reads the named scopes beside the whole-repository summary', () => {
    expect(parseCodeSizeBaseline(JSON.stringify({ ...base, scopes: [scope] }))?.scopes).toEqual([scope]);
  });

  it('regression: a baseline written before scopes existed still parses, with no scopes key', () => {
    const parsed = parseCodeSizeBaseline(JSON.stringify(base));
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty('scopes');
  });

  it('drops malformed scope entries without rejecting the baseline', () => {
    const parsed = parseCodeSizeBaseline(JSON.stringify({ ...base, scopes: [scope, { name: 'x' }] }));
    expect(parsed?.scopes).toEqual([scope]);
  });
});

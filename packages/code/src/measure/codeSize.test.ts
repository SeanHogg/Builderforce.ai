import { describe, expect, it } from 'vitest';
import { GOD_FILE_LINES, isMeasuredCodePath, isProductionCodePath, isTestPath, summarizeCodeSize, topDirOf } from './codeSize.js';

const lines = (n: number): string => Array.from({ length: n }, (_, i) => `const v${i} = ${i};`).join('\n') + '\n';

describe('path predicates', () => {
  it('isTestPath keeps the narrow rule; isProductionCodePath uses the full test rule', () => {
    expect(isTestPath('a/__tests__/x.ts')).toBe(true);
    expect(isTestPath('a/x.spec.ts')).toBe(true);
    expect(isTestPath('a/tests/x.ts')).toBe(false);
    expect(isProductionCodePath('a/tests/x.ts')).toBe(false);
    expect(isProductionCodePath('a/x.ts')).toBe(true);
  });

  it('measures code, not docs', () => {
    expect(isMeasuredCodePath('a.ts')).toBe(true);
    expect(isMeasuredCodePath('a.md')).toBe(false);
    expect(isMeasuredCodePath('a.png')).toBe(false);
  });

  it('topDirOf is the first segment', () => {
    expect(topDirOf('packages/x/y.ts')).toBe('packages');
    expect(topDirOf('y.ts')).toBe('.');
    expect(topDirOf('./api/y.ts')).toBe('api');
  });
});

describe('summarizeCodeSize', () => {
  const files = [
    { path: 'packages/a/x.ts', text: '// c\n/* a\nb */\nconst a = "//";\n' },
    { path: 'packages/a/x.test.ts', text: 'it(1);\nit(2);\n' },
    { path: 'api/big.ts', text: lines(GOD_FILE_LINES + 1) },
    { path: 'docs/readme.md', text: 'hello\n' },
  ];

  it('splits production and test, counts god files and buckets by top dir', () => {
    const s = summarizeCodeSize(files);
    expect(s.files).toBe(3);
    expect(s.codeLines).toBe(1 + GOD_FILE_LINES + 1);
    expect(s.testCodeLines).toBe(2);
    expect(s.godFiles).toBe(1);
    expect(s.byTopDir).toEqual({ packages: { code: 1, test: 2 }, api: { code: GOD_FILE_LINES + 1, test: 0 } });
    expect(s.largest[0]).toEqual({ path: 'api/big.ts', physicalLines: GOD_FILE_LINES + 1 });
  });

  it('a file of exactly 400 lines is not a god file, and topN caps largest', () => {
    const s = summarizeCodeSize([{ path: 'a.ts', text: lines(GOD_FILE_LINES) }, { path: 'b.ts', text: lines(2) }], { topN: 1 });
    expect(s.godFiles).toBe(0);
    expect(s.largest).toHaveLength(1);
  });
});

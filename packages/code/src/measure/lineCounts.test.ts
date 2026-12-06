import { describe, expect, it } from 'vitest';
import { codeLineCount, physicalLineCount } from './lineCounts.js';

describe('physicalLineCount', () => {
  it('is 0 for empty text and a trailing newline ends the last line', () => {
    expect(physicalLineCount('')).toBe(0);
    expect(physicalLineCount('a')).toBe(1);
    expect(physicalLineCount('a\n')).toBe(1);
    expect(physicalLineCount('a\nb')).toBe(2);
    expect(physicalLineCount('a\n\n')).toBe(2);
  });
});

describe('codeLineCount', () => {
  it('skips blank lines, // lines and block comments spanning lines', () => {
    const text = ['// header', '/*', ' * block', ' */', 'const a = 1;', '', 'const b = 2; // tail', ''].join('\n');
    expect(codeLineCount(text, 'x.ts')).toBe(2);
  });

  it('counts a string containing // as code', () => {
    expect(codeLineCount("const u = 'http://x';\n", 'x.ts')).toBe(1);
  });

  it('uses the hash comment family for python', () => {
    expect(codeLineCount('# c\nx = 1\n', 'a.py')).toBe(1);
  });

  it('regression: a comment-only edit does not change the count', () => {
    const before = 'const a = 1;\n';
    expect(codeLineCount(`// why\n${before}`, 'x.ts')).toBe(codeLineCount(before, 'x.ts'));
  });
});

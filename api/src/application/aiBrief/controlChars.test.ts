import { describe, expect, it } from 'vitest';
import { oneLine } from '../../infrastructure/aiBrief/fetchers/briefText';
import { stripControlChars } from './controlChars';

describe('stripControlChars', () => {
  it('removes NUL and the other C0 control characters but keeps tab, newline and carriage return', () => {
    expect(stripControlChars('a\u0000b\u0001c\u001Fd')).toBe('abcd');
    expect(stripControlChars('a\tb\nc\rd')).toBe('a\tb\nc\rd');
    expect(stripControlChars('plain text, ünïcödé 日本')).toBe('plain text, ünïcödé 日本');
  });

  it('passes null and undefined through', () => {
    expect(stripControlChars(null)).toBeNull();
    expect(stripControlChars(undefined)).toBeUndefined();
  });
});

describe('the fetchers\' shared oneLine', () => {
  it('regression: strips a NUL from a feed title before it collapses the whitespace', () => {
    expect(oneLine('  Agents\u0000   run\n here ')).toBe('Agents run here');
    expect(oneLine(null)).toBe('');
  });
});

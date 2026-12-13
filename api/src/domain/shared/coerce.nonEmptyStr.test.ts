import { describe, expect, it } from 'vitest';
import { nonEmptyStr } from './coerce';

describe('nonEmptyStr', () => {
  it('returns a non-empty string unchanged (whitespace is not trimmed)', () => {
    expect(nonEmptyStr('abc')).toBe('abc');
    expect(nonEmptyStr(' ')).toBe(' ');
  });

  it('returns undefined for an empty string', () => {
    expect(nonEmptyStr('')).toBeUndefined();
  });

  it('returns undefined for every non-string', () => {
    for (const v of [undefined, null, 0, 1, true, {}, [], ['a']]) expect(nonEmptyStr(v)).toBeUndefined();
  });

  it('regression: twiml / evermindDistillation coercion semantics are preserved', () => {
    expect(nonEmptyStr('x') ?? 'fallback').toBe('x');
    expect(nonEmptyStr('') ?? 'fallback').toBe('fallback');
  });
});

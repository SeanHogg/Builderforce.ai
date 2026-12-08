import { describe, expect, it } from 'vitest';
import { B, N, obj, S, SA, num, str } from './builtinToolSchema';

describe('builtinToolSchema', () => {
  it('exposes the primitive schema fragments', () => {
    expect(S).toEqual({ type: 'string' });
    expect(N).toEqual({ type: 'number' });
    expect(B).toEqual({ type: 'boolean' });
    expect(SA).toEqual({ type: 'array', items: { type: 'string' } });
  });

  it('obj builds an object schema, required defaulting to none', () => {
    expect(obj({ a: S })).toEqual({ type: 'object', properties: { a: S }, required: [] });
    expect(obj({ a: S }, ['a'])).toEqual({ type: 'object', properties: { a: S }, required: ['a'] });
  });

  it('str maps absent to the empty string and stringifies the rest', () => {
    expect(str(undefined)).toBe('');
    expect(str(null)).toBe('');
    expect(str(12)).toBe('12');
  });

  it('num is Number()', () => {
    expect(num('7')).toBe(7);
    expect(Number.isNaN(num('x'))).toBe(true);
  });
});

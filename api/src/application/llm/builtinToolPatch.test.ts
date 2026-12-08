import { describe, expect, it } from 'vitest';
import { argPatch, patchId, patchNum, PATCH_BOOL, patchStr, queryPath, touchedPatch } from './builtinToolPatch';

describe('argPatch', () => {
  it('copies only the supplied fields, coerced to their declared type', () => {
    const patch = argPatch({ name: 5, score: '7', skipped: undefined, nulled: null }, { name: patchStr, score: patchNum, skipped: patchStr, nulled: patchStr });
    expect(patch).toEqual({ name: '5', score: 7 });
  });

  it('applies a boolean field only when the argument IS a boolean', () => {
    const spec = { enabled: PATCH_BOOL };
    expect(argPatch({ enabled: false }, spec)).toEqual({ enabled: false });
    expect(argPatch({ enabled: 'true' }, spec)).toEqual({});
    expect(argPatch({}, spec)).toEqual({});
  });

  it('reads an id field through idArg and names the field when it is invalid', () => {
    expect(argPatch({ projectId: 12 }, { projectId: patchId })).toEqual({ projectId: 12 });
    expect(() => argPatch({ projectId: 'nope' }, { projectId: patchId })).toThrow(/projectId/);
  });

  it('keeps the base fields and lets a supplied field override them', () => {
    expect(argPatch({ a: 'x' }, { a: patchStr }, { a: 'base', b: 1 })).toEqual({ a: 'x', b: 1 });
  });
});

describe('touchedPatch', () => {
  it('stamps updatedAt on top of the supplied fields', () => {
    const patch = touchedPatch({ title: 't' }, { title: patchStr });
    expect(patch.title).toBe('t');
    expect(patch.updatedAt).toBeInstanceOf(Date);
  });
});

describe('queryPath', () => {
  const spec = { since: patchStr, days: patchNum };

  it('returns the bare path when nothing is supplied', () => {
    expect(queryPath('/api/x', {}, spec)).toBe('/api/x');
  });

  it('appends the supplied args in the spec order, not the arg order', () => {
    expect(queryPath('/api/x', { days: 7, since: '2026-01-01' }, spec)).toBe('/api/x?since=2026-01-01&days=7');
  });

  it('puts the fixed params first and always appends a query string', () => {
    expect(queryPath('/api/x', {}, spec, { dimension: 'channel' })).toBe('/api/x?dimension=channel');
    expect(queryPath('/api/x', { days: 3 }, spec, { dimension: 'page' })).toBe('/api/x?dimension=page&days=3');
  });

  it('regression: a numeric arg is coerced with Number(), matching the old per-tool String(num(...))', () => {
    expect(queryPath('/api/x', { days: '28' }, spec)).toBe('/api/x?days=28');
  });
});

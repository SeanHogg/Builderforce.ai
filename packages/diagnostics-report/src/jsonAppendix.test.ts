import { describe, expect, it } from 'vitest';
import { REPORT_BUDGET_CHARS, fitJson, jsonAppendix, withoutPath } from './jsonAppendix';

describe('jsonAppendix', () => {
  it('keeps the full payload while the whole report fits the budget', () => {
    const out = jsonAppendix(10, { a: 1 }, { compact: () => ({ a: 'compact' }), note: 'n' });
    expect(out[0]).toBe('-- Raw payload (JSON) --');
    expect(JSON.parse(out[1]!)).toEqual({ a: 1 });
  });

  it('swaps in the compact copy, with its note, when the body would push the report past the budget', () => {
    const out = jsonAppendix(REPORT_BUDGET_CHARS, { a: 1 }, { compact: () => ({ a: 'compact' }), note: 'elided!' });
    expect(out[1]).toBe('elided!');
    expect(JSON.parse(out[2]!)).toEqual({ a: 'compact' });
  });

  it('builds the compact copy only when it is needed', () => {
    let built = 0;
    jsonAppendix(0, { a: 1 }, { compact: () => { built += 1; return {}; }, note: '' });
    expect(built).toBe(0);
  });
});

describe('withoutPath', () => {
  it('removes a top-level and a nested dotted path without mutating the source', () => {
    const source = { a: { b: 1, c: 2 }, d: 3 };
    expect(withoutPath(source, 'd')).toEqual({ a: { b: 1, c: 2 } });
    expect(withoutPath(source, 'a.b')).toEqual({ a: { c: 2 }, d: 3 });
    expect(source).toEqual({ a: { b: 1, c: 2 }, d: 3 });
  });

  it('returns null for an absent path', () => {
    expect(withoutPath({ a: 1 }, 'x')).toBeNull();
    expect(withoutPath({ a: 1 }, 'a.b')).toBeNull();
    expect(withoutPath({ a: null }, 'a.b')).toBeNull();
  });
});

describe('fitJson', () => {
  const payload = { id: 'r', big: { rows: 'x'.repeat(300), keep: 1 }, other: 'y'.repeat(300) };

  it('is the plain one-line JSON when it fits', () => {
    expect(fitJson(payload, { maxChars: 10_000, elisionOrder: ['other'] })).toBe(JSON.stringify(payload));
  });

  it('drops listed paths in order and names them in _elided', () => {
    const parsed = JSON.parse(fitJson(payload, { maxChars: 450, elisionOrder: ['big.rows', 'other'] }));
    expect(parsed._elided).toEqual(['big.rows']);
    expect(parsed.big).toEqual({ keep: 1 });
    expect(parsed.other).toBeDefined();
  });

  it('skips an absent path instead of naming it', () => {
    const parsed = JSON.parse(fitJson(payload, { maxChars: 450, elisionOrder: ['nope', 'other'] }));
    expect(parsed._elided).toEqual(['other']);
  });

  it('falls back through the ordered skeletons, ending with one that always parses', () => {
    const json = fitJson(payload, {
      maxChars: 40,
      elisionOrder: ['other'],
      fallbacks: [() => ({ id: 'r', big: { keep: 1 }, _elided: ['partial'] }), () => ({ id: 'r', _elided: ['*'] })],
    });
    expect(JSON.parse(json)).toEqual({ id: 'r', _elided: ['*'] });
  });

  it('returns the first fallback that fits', () => {
    const json = fitJson(payload, {
      maxChars: 60,
      elisionOrder: [],
      fallbacks: [() => ({ id: 'r', _elided: ['partial'] }), () => ({ id: 'r', _elided: ['*'] })],
    });
    expect(JSON.parse(json)._elided).toEqual(['partial']);
  });
});

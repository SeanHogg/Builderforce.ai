import { describe, expect, it } from 'vitest';
import { canonicalJson } from './canonicalJson.js';

describe('canonicalJson', () => {
  it('regression: nested objects sort keys at every depth', () => {
    expect(canonicalJson({ b: 1, a: { d: 1, c: 2 } })).toBe('{"a":{"c":2,"d":1},"b":1}');
  });

  it('regression: unsorted keys of two payloads serialise identically', () => {
    expect(canonicalJson({ z: 1, a: 2, m: 3 })).toBe('{"a":2,"m":3,"z":1}');
    expect(canonicalJson({ m: 3, z: 1, a: 2 })).toBe(canonicalJson({ a: 2, m: 3, z: 1 }));
  });

  it('regression: integer-like keys sort as strings, not numerically', () => {
    expect(canonicalJson({ 2: 'b', 10: 'a' })).toBe('{"10":"a","2":"b"}');
  });

  it('regression: undefined is dropped from objects and written null in arrays', () => {
    expect(canonicalJson({ a: undefined, b: 1, c: () => 1 })).toBe('{"b":1}');
    expect(canonicalJson([1, undefined, 3])).toBe('[1,null,3]');
    expect(canonicalJson(undefined)).toBe('null');
  });

  it('regression: toJSON (Date) is honoured', () => {
    expect(canonicalJson(new Date('2026-01-02T03:04:05.000Z'))).toBe('"2026-01-02T03:04:05.000Z"');
    expect(canonicalJson({ at: new Date('2026-01-02T03:04:05.000Z'), a: 1 })).toBe('{"a":1,"at":"2026-01-02T03:04:05.000Z"}');
  });

  it('regression: arrays keep their order and sort the keys of their objects', () => {
    expect(canonicalJson([{ b: 1, a: 2 }, [3, 2, 1]])).toBe('[{"a":2,"b":1},[3,2,1]]');
  });

  it('regression: null, numbers, strings and booleans are written by JSON.stringify', () => {
    expect(canonicalJson(null)).toBe('null');
    expect(canonicalJson(1)).toBe('1');
    expect(canonicalJson('1')).toBe('"1"');
    expect(canonicalJson(1.5)).toBe('1.5');
    expect(canonicalJson(Number.NaN)).toBe('null');
    expect(canonicalJson(true)).toBe('true');
    expect(canonicalJson({ a: 'b,c:d' })).toBe('{"a":"b,c:d"}');
  });

  describe('legacyAudit', () => {
    it('regression: nested objects, unsorted keys, arrays and Date match the historical audit text', () => {
      expect(canonicalJson({ b: 1, a: { d: 1, c: 2 } }, { legacyAudit: true })).toBe('{"a":{"c":2,"d":1},"b":1}');
      expect(canonicalJson({ at: new Date('2026-01-02T03:04:05.000Z'), a: [{ y: 1, x: 2 }] }, { legacyAudit: true })).toBe(
        '{"a":[{"x":2,"y":1}],"at":"2026-01-02T03:04:05.000Z"}',
      );
    });

    it('regression: undefined is dropped from objects and written null in arrays', () => {
      expect(canonicalJson({ a: undefined, b: null, c: 1 }, { legacyAudit: true })).toBe('{"b":null,"c":1}');
      expect(canonicalJson([undefined, 1], { legacyAudit: true })).toBe('[null,1]');
    });

    it('regression: integer-like keys keep the engine order the stored digests were taken over', () => {
      expect(canonicalJson({ 10: 'a', 2: 'b', k: 1 }, { legacyAudit: true })).toBe('{"2":"b","10":"a","k":1}');
    });
  });
});

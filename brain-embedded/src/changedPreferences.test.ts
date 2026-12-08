import { describe, expect, it } from 'vitest';
import { changedPreferences } from './changedPreferences';

describe('changedPreferences', () => {
  it('is empty when nothing changed', () => {
    expect(changedPreferences({ a: true, b: ['x'] }, { a: true, b: ['x'] })).toEqual({});
  });

  it('returns only the keys whose value differs', () => {
    expect(changedPreferences({ a: false, b: ['x'] }, { a: true, b: ['x'] })).toEqual({ a: true });
  });

  it('compares arrays and objects by value, not identity', () => {
    expect(changedPreferences({ list: ['a', 'b'] }, { list: ['a', 'b'] })).toEqual({});
    expect(changedPreferences({ list: ['a', 'b'] }, { list: ['b', 'a'] })).toEqual({ list: ['b', 'a'] });
    expect(changedPreferences({ o: { k: 1 } }, { o: { k: 2 } })).toEqual({ o: { k: 2 } });
  });

  it('regression: a stale writer sends only its own change, never another surface\'s newer value', () => {
    const saved = { autoSelectOnFailover: false, failoverModels: [] as string[] };
    const next = { ...saved, autoSelectOnFailover: true };
    const patch = changedPreferences(saved, next);
    expect(patch).toEqual({ autoSelectOnFailover: true });
    expect('failoverModels' in patch).toBe(false);
  });
});

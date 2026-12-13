import { describe, expect, it } from 'vitest';
import { bindOwned } from './index';

describe('bindOwned', () => {
  it('regression: binds the value and its unbind releases the key', () => {
    const store = new Map<string, number>();
    const unbind = bindOwned(store, 'a', 1);
    expect(store.get('a')).toBe(1);
    unbind();
    expect(store.has('a')).toBe(false);
  });

  it('regression: an earlier owner unbinding never evicts the owner that took the key after it', () => {
    const store = new Map<string, number>();
    const first = bindOwned(store, 'a', 1);
    bindOwned(store, 'a', 2);
    first();
    expect(store.get('a')).toBe(2);
  });

  it('works over a WeakMap keyed by an object', () => {
    const store = new WeakMap<object, string>();
    const key = {};
    const unbind = bindOwned(store, key, 'rig');
    expect(store.get(key)).toBe('rig');
    unbind();
    expect(store.get(key)).toBeUndefined();
  });
});

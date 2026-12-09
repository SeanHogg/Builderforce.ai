import { describe, expect, it } from 'vitest';
import { canGoStale, freshnessOf, STALE_AFTER_MS } from './freshness';

describe('freshnessOf', () => {
  it('counts whole seconds since the last event and is stale only after 30s', () => {
    expect(freshnessOf(1000, 1000)).toEqual({ seconds: 0, stale: false });
    expect(freshnessOf(1000, 1000 + STALE_AFTER_MS)).toEqual({ seconds: 30, stale: false });
    expect(freshnessOf(1000, 1000 + STALE_AFTER_MS + 1)).toEqual({ seconds: 30, stale: true });
  });

  it('regression: never flags stale when the target cannot go stale', () => {
    expect(freshnessOf(1000, 1000 + 2 * STALE_AFTER_MS, false)).toEqual({ seconds: 60, stale: false });
  });

  it('only a remote target can go stale; an in-tab run cannot', () => {
    expect(canGoStale({ targetId: 'browser' })).toBe(false);
    expect(canGoStale({ targetId: 'container' })).toBe(true);
  });

  it('never goes negative when the event is newer than the clock reading', () => {
    expect(freshnessOf(5000, 1000)).toEqual({ seconds: 0, stale: false });
  });
});

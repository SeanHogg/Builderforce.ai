import { describe, expect, it } from 'vitest';
import { NAVIGATION_FEATURE_IDS, isNavigationFeatureId } from './index';

describe('navigation features', () => {
  it('lists each module once and recognises it', () => {
    expect(new Set(NAVIGATION_FEATURE_IDS).size).toBe(NAVIGATION_FEATURE_IDS.length);
    for (const id of NAVIGATION_FEATURE_IDS) expect(isNavigationFeatureId(id)).toBe(true);
  });

  it('refuses retired ids, core destinations and non-strings', () => {
    for (const value of ['seat', 'challenges', 'settings', 'create', '', null, undefined, 3]) {
      expect(isNavigationFeatureId(value)).toBe(false);
    }
  });
});

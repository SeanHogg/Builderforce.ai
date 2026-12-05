import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: vi.fn(),
  invalidateCached: vi.fn(),
}));

import { DEFAULT_EMAIL_PREFERENCES, consentAllows, getEmailPreferencesBatch } from './emailPreferences';

const state = (over: Partial<typeof DEFAULT_EMAIL_PREFERENCES> = {}) => ({ ...DEFAULT_EMAIL_PREFERENCES, ...over });

describe('getEmailPreferencesBatch', () => {
  it('regression: reads the whole batch\'s consent in ONE query and gives a missing row the all-allowed default', async () => {
    const db = fakeDb([[
      { email: 'out@example.test', productUpdates: true, onboardingTips: true, digests: false, unsubscribedAll: false },
      { email: 'gone@example.test', productUpdates: true, onboardingTips: true, digests: true, unsubscribedAll: true },
    ]]);
    const result = await getEmailPreferencesBatch(db as never, ['In@Example.test', 'out@example.test', 'gone@example.test']);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.kind).toBe('select');
    expect(db.calls[0]!.chain).toEqual(['from', 'where']);
    expect(result.get('in@example.test')).toEqual(DEFAULT_EMAIL_PREFERENCES);
    expect(result.get('out@example.test')).toEqual(state({ digests: false }));
    expect(result.get('gone@example.test')).toEqual(state({ unsubscribedAll: true }));
    expect(result.size).toBe(3);
  });

  it('asks nothing for an empty batch and de-duplicates addresses that differ only by case', async () => {
    const empty = fakeDb([]);
    expect((await getEmailPreferencesBatch(empty as never, [])).size).toBe(0);
    expect(empty.calls).toHaveLength(0);

    const db = fakeDb([[]]);
    const result = await getEmailPreferencesBatch(db as never, ['A@x.test', 'a@x.test ']);
    expect(result.size).toBe(1);
  });
});

describe('consentAllows', () => {
  it('applies the category flag, and a global unsubscribe wins over it', () => {
    expect(consentAllows(state(), 'digests')).toBe(true);
    expect(consentAllows(state({ digests: false }), 'digests')).toBe(false);
    expect(consentAllows(state({ digests: false }), 'product_updates')).toBe(true);
    expect(consentAllows(state({ unsubscribedAll: true }), 'digests')).toBe(false);
  });
});

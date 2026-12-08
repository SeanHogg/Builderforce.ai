import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { getAccountBrainPreferences, parseAccountBrainPreferences, setAccountBrainPreferences } from './accountBrainPreferences';
import type { Db } from '../../infrastructure/database/connection';
import type { UserId } from '../../domain/shared/types';

describe('regression: PUT merges a partial body - an absent field keeps its stored value', () => {
  it('a save that omits the failover keys leaves them stored', async () => {
    const db = fakeDb([[{ value: { effort: 'balanced', autoSelectOnFailover: true, failoverModels: ['or/b'] } }], []]);
    const saved = await setAccountBrainPreferences(undefined, db as unknown as Db, 7, 'user-f1' as UserId, { effort: 'quick' });
    expect(saved).toMatchObject({ effort: 'quick', autoSelectOnFailover: true, failoverModels: ['or/b'] });
  });
  it('a save of only autoSelectOnFailover leaves the list and every other field', async () => {
    const db = fakeDb([[{ value: { effort: 'thorough', autoSelectOnFailover: true, failoverModels: ['or/b'] } }], []]);
    const saved = await setAccountBrainPreferences(undefined, db as unknown as Db, 7, 'user-f2' as UserId, { autoSelectOnFailover: false });
    expect(saved.effort).toBe('thorough');
    expect(saved.failoverModels).toEqual(['or/b']);
    expect(saved).not.toHaveProperty('autoSelectOnFailover');
  });
});

describe('regression: the gateway reads autoSelectOnFailover through the cache and a PUT invalidates it (PRD 51 D3)', () => {
  it('a save is visible to the very next read - the cached off value is not served after opting in', async () => {
    const user = 'user-f-cache' as UserId;
    const db = fakeDb([[], [], [], [{ value: { autoSelectOnFailover: true } }]]);
    const before = await getAccountBrainPreferences(undefined, db as unknown as Db, 7, user);
    expect(before.autoSelectOnFailover).toBeUndefined();
    // Served from the cache: no second query.
    await getAccountBrainPreferences(undefined, db as unknown as Db, 7, user);
    expect(db.calls).toHaveLength(1);
    await setAccountBrainPreferences(undefined, db as unknown as Db, 7, user, { autoSelectOnFailover: true });
    const after = await getAccountBrainPreferences(undefined, db as unknown as Db, 7, user);
    expect(after.autoSelectOnFailover).toBe(true);
  });
});

describe('regression: account Brain preferences carry the PRD 51 D3 failover setting', () => {
  it('stores nothing for the defaults (off, empty list)', () => {
    const parsed = parseAccountBrainPreferences({ autoSelectOnFailover: false, failoverModels: [] });
    expect(parsed).not.toHaveProperty('autoSelectOnFailover');
    expect(parsed).not.toHaveProperty('failoverModels');
  });
  it('keeps an opted-in switch and a trimmed, deduplicated, bounded ordered list', () => {
    const many = Array.from({ length: 20 }, (_, i) => `m${i}`);
    const parsed = parseAccountBrainPreferences({ autoSelectOnFailover: true, failoverModels: [' or/a ', 'or/a', 3, '', ...many] });
    expect(parsed.autoSelectOnFailover).toBe(true);
    expect(parsed.failoverModels?.[0]).toBe('or/a');
    expect(parsed.failoverModels).toHaveLength(10);
  });
  it('ignores a malformed list', () => {
    expect(parseAccountBrainPreferences({ failoverModels: 'or/a' })).not.toHaveProperty('failoverModels');
  });
});

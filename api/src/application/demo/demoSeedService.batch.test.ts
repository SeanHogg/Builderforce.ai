import { describe, expect, it } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { existingProjectIdsByKey } from './demoSeedService';

/** Counts statements; every `select().from().where()` resolves `rows`. */
function fakeDb(rows: Array<{ id: number; key: string }>) {
  const state = { selects: 0 };
  const db = {
    select: () => { state.selects++; return { from: () => ({ where: async () => rows }) }; },
  } as unknown as Db;
  return { db, state };
}

describe('existingProjectIdsByKey', () => {
  it('regression: N blueprint keys are resolved in ONE statement, keyed by project key', async () => {
    const { db, state } = fakeDb([{ id: 11, key: 'ALPHA' }, { id: 12, key: 'BETA' }]);
    const found = await existingProjectIdsByKey(db, 7, ['ALPHA', 'BETA', 'GAMMA']);
    expect(state.selects).toBe(1);
    expect(Object.fromEntries(found)).toEqual({ ALPHA: 11, BETA: 12 });
  });

  it('issues no statement for an empty key list', async () => {
    const { db, state } = fakeDb([]);
    expect((await existingProjectIdsByKey(db, 7, [])).size).toBe(0);
    expect(state.selects).toBe(0);
  });
});

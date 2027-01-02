/** What the lease check of a synced connection reads. The rule itself is proved on real Postgres in `canvasSyncLimits.pglite.test.ts`. */
import { describe, expect, it } from 'vitest';
import type { Db } from '../../../infrastructure/database/connection';
import { fakeDb } from '../../../../test/fakeDb';
import { lockConnectionEnds } from './syncedObjectLock';

const NOW = new Date('2027-01-01T12:00:00.000Z');
const ctx = { auth: { tenantId: 7, userId: 'eddie', role: 'developer' }, now: NOW };
const edge = { id: 'e', sourceObjectId: 'a', targetObjectId: 'b', kind: 'reference' };
const end = (id: string, lockedBy: string | null = null) => ({ id, content: null, lockedBy, lockExpiresAt: lockedBy && new Date(NOW.getTime() + 60_000) });
const ask = (db: ReturnType<typeof fakeDb>, next: typeof edge | null) => lockConnectionEnds(db as unknown as Db, ctx, 'board', 'e', next);

describe('the ends of a synced connection', () => {
  it.each([['added or changed', edge], ['removed', null]] as const)('regression: one %s costs one locking read while nobody holds an end', async (_what, next) => {
    const db = fakeDb([[end('a'), end('b', 'eddie')]]);
    const { ends, refusal } = await ask(db, next);
    expect(['a', 'b', 'c'].map((id) => ends.has(id))).toEqual([true, true, false]);
    expect(refusal).toBeNull();
    expect(db.calls.map(({ chain }) => chain)).toEqual([['from', 'where', 'orderBy', 'for']]);
  });

  it('what is stored is read when somebody else holds an end, and decides', async () => {
    const held = [end('a'), end('b', 'olive')];
    expect((await ask(fakeDb([held, []]), edge)).refusal).toMatchObject({ status: 'rejected', detail: 'canvas_object_locked' });
    // The same connection as is stored: no change.
    expect((await ask(fakeDb([held, [{ ...edge, label: null, metadata: null }]]), edge)).refusal).toBeNull();
  });
});

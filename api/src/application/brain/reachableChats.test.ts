import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { reachableChats } from './chatAccess';

const chat = (id: number, visibility: string, ownerId = 'bob') => ({ id, ownerId, visibility });
const reached = async (db: ReturnType<typeof fakeDb>, chatIds: number[]) =>
  [...await reachableChats(db as never, { chatIds, tenantId: 7, userId: 'ann' })].sort();
const asked = (db: ReturnType<typeof fakeDb>) => db.calls.map(({ kind }) => kind);

describe('reachableChats', () => {
  it('a person reaches their own chats and the shared ones, without a second question', async () => {
    const db = fakeDb([[chat(1, 'locked', 'ann'), chat(2, 'shared')]]);
    expect(await reached(db, [1, 2, 3])).toEqual([1, 2]);
    expect(asked(db)).toEqual(['select']);
  });

  it('and of the locked ones those they are a member of, asked about together', async () => {
    const db = fakeDb([[chat(1, 'locked'), chat(2, 'locked'), chat(3, 'locked')], [{ chatId: 2 }], []]);
    expect(await reached(db, [1, 2, 3])).toEqual([2]);
    expect(asked(db)).toEqual(['select', 'select', 'update']);
  });

  it('an invitation that waited for them counts', async () => {
    const db = fakeDb([[chat(1, 'locked')], [], [{ chatId: 1 }], [{ chatId: 1 }]]);
    expect(await reached(db, [1])).toEqual([1]);
  });

  it('no chats, no question', async () => {
    const db = fakeDb();
    expect(await reached(db, [])).toEqual([]);
    expect(asked(db)).toEqual([]);
  });
});

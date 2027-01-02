/** In which order a message is written. That the order holds is proved on real Postgres in `canvasSyncLimits.pglite.test.ts`. */
import { expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { appendTimelineBatch, appendTimelineMessage } from './timelineWriter';

const message = (clientMessageId: string) => ({ sessionId: 's', tenantId: 7, clientMessageId, role: 'user', body: 'hi', metadata: {}, createdBy: 'ann' });

it.each([['its own time', { createdAt: new Date('2027-01-01T12:00:00.000Z') }], ['no time', {}]])('regression: a message with %s is written after the session row is locked, in one transaction', async (_what, time) => {
  const db = fakeDb([[{ id: 's' }], [{ id: 5 }]]), transaction = vi.spyOn(db, 'transaction');
  expect(await appendTimelineMessage(db as unknown as Db, { ...message('m'), ...time })).toMatchObject({ inserted: true, message: { id: 5 } });
  expect(transaction).toHaveBeenCalledTimes(1);
  const kinds = db.calls.map(({ kind }) => kind);
  expect(db.calls[0]).toMatchObject({ kind: 'select', chain: ['from', 'where', 'for'] });
  expect(kinds.indexOf('insert')).toBeGreaterThan(0);
});

it('regression: a batch is one transaction, each message after the lock', async () => {
  const db = fakeDb([[{ id: 's' }], [{ id: 5 }], [], [{ id: 's' }], [{ id: 6 }]]), transaction = vi.spyOn(db, 'transaction');
  expect(await appendTimelineBatch(db as unknown as Db, [message('a'), message('b')])).toEqual({ lastId: 6, inserted: 2, messages: 2 });
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(db.calls.map(({ kind }) => kind)).toEqual(['select', 'insert', 'update', 'select', 'insert', 'update']);
});

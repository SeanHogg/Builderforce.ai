import { expect, it } from 'vitest';
import type { JournalEvent, SyncReceipt } from './records.js';
import { createMemoryLocalFirstStore } from './store.js';
import { settleReceipts } from './syncReceipts.js';
import { emptySyncSummary } from './syncSummary.js';

const AT = '2026-11-09T00:00:00.000Z';
const BOUND = { kind: 'bound' as const, tenantId: '7' };
const TICKET = '22222222-2222-4222-8222-222222222222';

/** One pending import of a ticket, settled by `answer`: what is pending afterwards, and the counts. */
async function settled(answer: Partial<SyncReceipt> | null) {
  const store = createMemoryLocalFirstStore();
  await store.transact((tx) => tx.append({
    idempotencyKey: TICKET, clientEntityId: TICKET, entityType: 'ticket', operation: 'import',
    schemaVersion: 1, occurredAt: AT, dependsOn: [], destination: BOUND, payload: {},
  }));
  const events: JournalEvent[] = await store.read((tx) => tx.pending(BOUND));
  const byEvent = new Map(answer ? events.map(({ eventId }) => [eventId, { eventId, receivedAt: AT, status: 'accepted', ...answer } as SyncReceipt]) : []);
  const summary = emptySyncSummary();
  await store.transact((tx) => settleReceipts(tx, { destination: BOUND, events, byEvent, now: () => new Date(AT) }, summary));
  return { pending: await store.read((tx) => tx.pending(BOUND)), summary };
}

it('an accepted event is acknowledged and counted', async () => {
  const { pending, summary } = await settled({ serverVersion: 1 });
  expect(pending).toEqual([]);
  expect(summary).toMatchObject({ pushed: 1, rejected: 0 });
});

it('an event the server holds stays pending with its hold', async () => {
  const { pending, summary } = await settled({ status: 'dependency_pending', detail: 'dependency_unresolved' });
  expect(pending).toMatchObject([{ holdKind: 'dependency_pending', holdAttempts: 1, holdDetail: 'dependency_unresolved' }]);
  expect(summary).toMatchObject({ pushed: 0, dependencyPending: 1 });
});

it('an event without an answer, or with one this version does not know, stays pending and is not held', async () => {
  for (const answer of [null, { status: 'later' } as unknown as Partial<SyncReceipt>]) {
    const { pending } = await settled(answer);
    expect(pending).toHaveLength(1);
    expect(pending[0]!.holdKind).toBeUndefined();
  }
});

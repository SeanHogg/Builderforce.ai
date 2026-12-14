import { expect, it, vi } from 'vitest';
import { createMemoryLocalFirstStore, newLocalRecord } from './store.js';
import { CommittedState } from './storeState.js';

it('regression: sync status projects only the queue tables even with an unrelated record in the store', async () => {
  const memory = createMemoryLocalFirstStore();
  await memory.transact(async tx => {
    await tx.put(newLocalRecord({ id: 't', entityType: 'ticket', deviceId: 'd', payload: 'body' }));
    await tx.putReceipt({ eventId: 'e', status: 'accepted', receivedAt: '2026-12-13T00:00:00Z' });
  });
  const view = vi.spyOn(CommittedState.prototype, 'view');
  try {
    const facts = memory.syncFacts();
    expect(Object.keys(facts).sort()).toEqual(['conflicts', 'events', 'receipts']);
    expect(facts.receipts.map(r => r.eventId)).toEqual(['e']);
    expect(view).not.toHaveBeenCalled();
  } finally {
    view.mockRestore();
  }
});

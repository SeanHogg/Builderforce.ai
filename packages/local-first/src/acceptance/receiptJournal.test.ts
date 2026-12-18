import { expect, it } from 'vitest';
import { createReceiptJournal } from './receiptJournal.js';

it('replays a (device, event id) from its stored receipt and refuses another payload under it', () => {
  const journal = createReceiptJournal();
  const event = { eventId: 'e1', payload: { statement: 'Build once.' } };
  expect(journal.replay('device', event)).toBeUndefined();
  journal.record('device', event, { eventId: 'e1', status: 'accepted', receivedAt: 'at', serverVersion: 1 });
  journal.record('device', { eventId: 'e2', payload: null }, { eventId: 'e2', status: 'conflict', receivedAt: 'at', detail: 'entity_already_imported' });
  expect(journal.replay('device', event)).toEqual({ eventId: 'e1', status: 'duplicate', receivedAt: 'at', serverVersion: 1 });
  expect(journal.replay('device', { eventId: 'e2', payload: null })).toMatchObject({ status: 'conflict', detail: 'entity_already_imported' });
  expect(journal.replay('device', { eventId: 'e1', payload: { statement: 'Other.' } }))
    .toEqual({ eventId: 'e1', status: 'rejected', receivedAt: 'at', detail: 'event_payload_mismatch' });
  expect(journal.replay('other-device', event)).toBeUndefined();
});

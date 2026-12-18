import { hashPayload } from '../payloadHash.js';
import type { JournalEvent, SyncReceipt } from '../records.js';

/**
 * The platform's receipt journal, for the fake servers: the replay rule of `handleSyncPush` /
 * `replayReceipt` (`api/src/application/sync/syncPersist.ts`). A redelivered (device, eventId)
 * is answered from its stored receipt, never applied again: `accepted` replays as `duplicate`,
 * any other status as itself, and a different payload under a used event id is `rejected`
 * `event_payload_mismatch`. The idempotency key is NOT read: the server dedupes by event id.
 */
export interface ReceiptJournal {
  replay(deviceId: string, event: Pick<JournalEvent, 'eventId' | 'payload'>): SyncReceipt | undefined;
  record(deviceId: string, event: Pick<JournalEvent, 'eventId' | 'payload'>, receipt: SyncReceipt): SyncReceipt;
}

export function createReceiptJournal(): ReceiptJournal {
  const stored = new Map<string, { payloadHash: string; receipt: SyncReceipt }>();
  const keyOf = (deviceId: string, eventId: string): string => JSON.stringify([deviceId, eventId]);
  return {
    replay(deviceId, event) {
      const existing = stored.get(keyOf(deviceId, event.eventId));
      if (!existing) return undefined;
      if (existing.payloadHash !== hashPayload(event.payload)) {
        return { eventId: event.eventId, status: 'rejected', receivedAt: existing.receipt.receivedAt, detail: 'event_payload_mismatch' };
      }
      return { ...existing.receipt, status: existing.receipt.status === 'accepted' ? 'duplicate' : existing.receipt.status };
    },
    record(deviceId, event, receipt) {
      stored.set(keyOf(deviceId, event.eventId), { payloadHash: hashPayload(event.payload), receipt });
      return receipt;
    },
  };
}

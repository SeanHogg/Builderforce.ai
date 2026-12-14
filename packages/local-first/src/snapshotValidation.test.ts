import { expect, it } from 'vitest';
import { isLocalFirstSnapshot } from './journalReplay.js';
import { createTransactionalRecordStore, decodeTransactionalSnapshot } from './transactionalRecord.js';

it('retains optional partition fields when decoding a snapshot', async () => {
  const bytes = await createTransactionalRecordStore().exportSnapshotBytes();
  const base = decodeTransactionalSnapshot(bytes);
  const snapshot = { ...base, stubs: [], partitionDeclarations: [], partitionPointers: {} };
  expect(isLocalFirstSnapshot(snapshot)).toBe(true);
  expect(isLocalFirstSnapshot({ ...snapshot, receipts: null })).toBe(false);
  expect(decodeTransactionalSnapshot(new TextEncoder().encode(JSON.stringify(snapshot)))).toEqual(snapshot);
});

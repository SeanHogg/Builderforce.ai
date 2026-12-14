import { describe, expect, it } from 'vitest';
import type { LocalRecord } from './records.js';
import { createMemoryLocalFirstStore, newLocalRecord, type LocalFirstDelta } from './store.js';
import { encodeDeltaFrame } from './journalCodec.js';

/**
 * Rows that COUNT every property read of them. The store adopts initial rows without copying them, so a commit that
 * walked, cloned, froze, hashed or re-indexed the committed state would read these rows, and the count would grow
 * with the store.
 */
function countedRows(count: number): { rows: LocalRecord[]; reads: () => number; reset: () => void } {
  let reads = 0;
  const rows = Array.from({ length: count }, (_, index) => {
    const row = newLocalRecord({ id: `seed-${index}`, entityType: 'ticket', payload: { title: `seed ${index}` }, deviceId: 'd' });
    return new Proxy(row, {
      get(target, key, receiver) {
        reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
  });
  return { rows, reads: () => reads, reset: () => { reads = 0; } };
}

interface Work {
  /** Reads of the rows the commit did NOT touch. */
  untouchedReads: number;
  /** The bytes the host's journal append would write. */
  frameBytes: number;
}

async function workOfOneCommit(stored: number): Promise<Work> {
  const counted = countedRows(stored);
  let frameBytes = 0;
  const store = createMemoryLocalFirstStore(
    { records: counted.rows, events: [], mappings: [], receipts: [], conflicts: [], cursors: {}, nextSequence: 1 },
    { onCommit: async (delta: LocalFirstDelta) => { frameBytes = encodeDeltaFrame(delta).byteLength; } },
  );
  const changes: unknown[] = [];
  store.subscribe((change) => { changes.push(change); });
  counted.reset(); // indexing the initial rows on construction is the open's cost, not a commit's
  await store.transact(async (tx) => {
    await tx.put(newLocalRecord({ id: 'run-1', entityType: 'execution', payload: { status: 'running', checkpoint: { step: 1, state: 'x'.repeat(10_000) } }, deviceId: 'd', occurredAt: '2026-12-13T00:00:00.000Z' }));
  });
  expect(changes).toHaveLength(1);
  return { untouchedReads: counted.reads(), frameBytes };
}

describe('regression: a 1-record commit costs the delta, never the store (2026-12-13 typing lag during a run)', () => {
  it('regression: the same work with 10 and with 10,000 rows stored: no stored row is read, the frame is the same', async () => {
    const small = await workOfOneCommit(10);
    const big = await workOfOneCommit(10_000);
    expect(big).toEqual(small);
    expect(big.untouchedReads).toBe(0);
  });

  it('regression: encode is delta-only: the frame carries the one row, not the 10,000 beside it', async () => {
    const { frameBytes } = await workOfOneCommit(10_000);
    expect(frameBytes).toBeGreaterThan(10_000);
    expect(frameBytes).toBeLessThan(11_000);
  });
});

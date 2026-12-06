import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storageCapReachedError } from '../../domain/tenant/planLimitError';

const { assertAvailable } = vi.hoisted(() => ({ assertAvailable: vi.fn() }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: assertAvailable }));

import { appendRawOutcome } from './brainMessageStore';

/** A db whose chat touch names tenant 5; any insert is a write the cap must have stopped. */
function cappedWriteDb() {
  const insert = vi.fn(() => { throw new Error('wrote past the cap'); });
  const db = {
    update: () => ({ set: () => ({ where: () => ({ returning: async () => [{ tenantId: 5, lastSeq: 0 }] }) }) }),
    insert,
  } as never;
  return { db, insert };
}

beforeEach(() => {
  assertAvailable.mockReset();
  assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 50, capBytes: 50, plan: 'free' }));
});

describe('appendRawOutcome storage cap', () => {
  it('regression: storage cap blocks capped writers at 100% (no message is written)', async () => {
    const { db, insert } = cappedWriteDb();
    await expect(appendRawOutcome(db, 1, [{ role: 'user', content: 'hi' }])).rejects.toMatchObject({ status: 402, code: 'storage_cap_reached' });
    expect(assertAvailable).toHaveBeenCalledWith(db, 5, undefined);
    expect(insert).not.toHaveBeenCalled();
  });

  it('forwards a system-write exemption to the guard', async () => {
    const { db } = cappedWriteDb();
    await expect(appendRawOutcome(db, 1, [{ role: 'assistant', content: 'x' }], { exempt: 'consolidation' })).rejects.toBeDefined();
    expect(assertAvailable).toHaveBeenCalledWith(db, 5, { exempt: 'consolidation' });
  });

  it('regression: an empty append never consults the cap (nothing to write, nothing to refuse)', async () => {
    const { db } = cappedWriteDb();
    await expect(appendRawOutcome(db, 1, [])).resolves.toEqual({ rows: [], written: [], writtenRows: [] });
    expect(assertAvailable).not.toHaveBeenCalled();
  });
});

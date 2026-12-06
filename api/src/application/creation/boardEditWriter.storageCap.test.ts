import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanLimitError, storageCapReachedError } from '../../domain/tenant/planLimitError';

const { assertAvailable } = vi.hoisted(() => ({ assertAvailable: vi.fn() }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: assertAvailable }));

import { dbOf } from '../sync/importers/__fixtures__/importerHarness';
import { applyBoardEdit, type BoardEdit } from './boardEditWriter';
import { objectUpsertStatement } from './creationGraphWriter';

const SESSION = '22222222-2222-4222-8222-222222222222';
const OBJECT = '11111111-1111-4111-8111-111111111111';

const edit = (extra: Partial<BoardEdit> = {}): BoardEdit => ({
  sessionId: SESSION,
  tenantId: 7,
  authorUserId: 'user-1',
  eventType: 'object.created',
  eventObjectId: OBJECT,
  eventPayload: { objectId: OBJECT },
  idempotencyKey: 'sync:evt-1',
  content: (db) => [objectUpsertStatement(db, SESSION, { id: OBJECT, kind: 'note', canvasData: { x: 1 }, content: { title: 'A' } }, 'user-1')],
  ...extra,
});

beforeEach(() => {
  assertAvailable.mockReset();
  assertAvailable.mockResolvedValue(undefined);
});

describe('applyBoardEdit: the storage cap', () => {
  it('regression: a board edit is refused with 402 storage_cap_reached at the cap, and the edit does not land', async () => {
    assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 50, capBytes: 50, plan: 'free' }));
    const tx = dbOf([[{ revision: 4 }], [], [{ id: OBJECT }], [], []]);
    const failure = await applyBoardEdit(tx, edit()).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PlanLimitError);
    // The refusal is raised inside the edit's own savepoint, so it rolls back with it.
    expect(tx.savepoints()).toBe(1);
  });

  it('asks the guard about the board\'s own tenant', async () => {
    await applyBoardEdit(dbOf([[{ revision: 4 }], [], [{ id: OBJECT }], [], []]), edit());
    expect(assertAvailable).toHaveBeenCalledTimes(1);
    expect(assertAvailable).toHaveBeenCalledWith(expect.anything(), 7, undefined);
  });

  it('passes a named exemption through (a delete\'s bookkeeping edit must still land at the cap)', async () => {
    await applyBoardEdit(dbOf([[{ revision: 4 }], [], [{ id: OBJECT }], [], []]), edit({ guard: { exempt: 'cleanup' } }));
    expect(assertAvailable).toHaveBeenCalledWith(expect.anything(), 7, { exempt: 'cleanup' });
  });

  it('never consults the guard for a replay, a missing board or a refused edit (nothing is written)', async () => {
    await applyBoardEdit(dbOf([[{ revision: 4 }], [{ revision: 5 }]]), edit());
    await applyBoardEdit(dbOf([[]]), edit());
    await applyBoardEdit(dbOf([[{ revision: 4 }], [], []]), edit({ refuse: () => 'canvas_object_invalid' }));
    expect(assertAvailable).not.toHaveBeenCalled();
  });
});

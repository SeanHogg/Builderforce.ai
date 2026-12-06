import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanLimitError, storageCapReachedError } from '../../domain/tenant/planLimitError';

const h = vi.hoisted(() => ({ assertAvailable: vi.fn(), broadcast: vi.fn(async () => undefined) }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: h.assertAvailable }));
vi.mock('../creation/creationGraphWriter', () => ({ creationGraphStatements: () => [], isCreationEventWriteConflict: () => false }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: h.broadcast, creationSessionRoomName: () => 'room' }));

import { fakeDb } from '../../../test/fakeDb';
import { rewriteBoardGraph, type RewriteBoardGraphInput } from './rewriteBoardGraph';

const SESSION = '22222222-2222-4222-8222-222222222222';
const session = { id: SESSION, revision: 3, viewport: { x: 0, y: 0, zoom: 1 } };
const env = { SESSION_ROOM: undefined } as never;

function dbWith() {
  const db = fakeDb([[session], [], []]);
  const batch = vi.fn(async () => []);
  return { db: Object.assign(db, { batch }) as never, batch };
}

const input = (extra: Partial<RewriteBoardGraphInput<number>> = {}): RewriteBoardGraphInput<number> => ({
  sessionId: SESSION,
  tenantId: 7,
  actor: { type: 'agent', ref: 'minutes', userId: null },
  eventType: 'canvas.project_placed',
  operation: 'test',
  edit: () => ({ graph: { objects: [], connections: [] }, result: 1 }),
  ...extra,
});

beforeEach(() => {
  h.assertAvailable.mockReset();
  h.assertAvailable.mockResolvedValue(undefined);
  h.broadcast.mockClear();
});

describe('rewriteBoardGraph: the storage cap', () => {
  it('regression: a board rewrite is refused with 402 storage_cap_reached at the cap, and nothing is written', async () => {
    h.assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 50, capBytes: 50, plan: 'free' }));
    const { db, batch } = dbWith();
    await expect(rewriteBoardGraph(db, env, input())).rejects.toBeInstanceOf(PlanLimitError);
    expect(batch).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
  });

  it('is not swallowed as a lost race: the refusal reaches the caller instead of reporting "conflict"', async () => {
    h.assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 1, capBytes: 1, plan: 'pro' }));
    const { db } = dbWith();
    const outcome = await rewriteBoardGraph(db, env, input()).catch((error: unknown) => error);
    expect(outcome).toBeInstanceOf(PlanLimitError);
  });

  it('writes when under the cap, asking the guard about the board\'s tenant with the worker env', async () => {
    const { db, batch } = dbWith();
    const outcome = await rewriteBoardGraph(db, env, input());
    expect(outcome).toMatchObject({ status: 'written', revision: 4 });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(h.assertAvailable).toHaveBeenCalledWith(db, 7, { env });
  });

  it('passes a named exemption through (consolidation and other system writes)', async () => {
    const { db } = dbWith();
    await rewriteBoardGraph(db, env, input({ guard: { exempt: 'consolidation' } }));
    expect(h.assertAvailable).toHaveBeenCalledWith(db, 7, { env, exempt: 'consolidation' });
  });

  it('does not consult the guard when nothing changes or the board is missing (no write)', async () => {
    await rewriteBoardGraph(dbWith().db, env, input({ edit: () => ({ unchanged: 1 }) }));
    const missing = fakeDb([[]]);
    expect(await rewriteBoardGraph(Object.assign(missing, { batch: vi.fn() }) as never, env, input())).toEqual({ status: 'missing' });
    expect(h.assertAvailable).not.toHaveBeenCalled();
  });
});

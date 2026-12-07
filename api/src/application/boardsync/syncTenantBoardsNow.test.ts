import { describe, expect, it, vi } from 'vitest';

const ops = vi.hoisted(() => ({ runOperation: vi.fn(async () => ({ key: 'board-sync', ok: true, summary: 'synced=1', detail: { raw: 1 } })) }));
vi.mock('../operations/runOperation', () => ops);

import { syncTenantBoardsNow } from './syncTenantBoardsNow';

describe('syncTenantBoardsNow', () => {
  it('runs board-sync through runOperation scoped to the tenant, as the acting user, without leaking the detail', async () => {
    const env = {} as never;
    const db = {} as never;
    const result = await syncTenantBoardsNow(env, db, 42, 'u1');
    expect(ops.runOperation).toHaveBeenCalledWith('board-sync', { env, db, actorUserId: 'u1', trigger: 'manual', params: { tenantId: 42 } });
    expect(result).toEqual({ key: 'board-sync', ok: true, summary: 'synced=1' });
  });
});

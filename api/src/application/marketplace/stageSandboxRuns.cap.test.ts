import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  check: vi.fn(),
  dispatch: vi.fn(),
}));
vi.mock('../credits/containerMinutesGate', () => ({ containerMinutesGate: { check: h.check, settleSpan: vi.fn() } }));
vi.mock('./dispatchStageSandbox', () => ({ dispatchStageSandbox: h.dispatch }));

import { ensureStageSandboxRun } from './stageSandboxRuns';
import { stageSandboxRuns } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

function fakeDb() {
  const inserted: Array<Record<string, unknown>> = [];
  const db = {
    select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [] }) }) }) }),
    insert: (table: unknown) => ({
      values: (row: Record<string, unknown>) => {
        if (table === stageSandboxRuns) inserted.push(row);
        return { returning: async () => [{ id: 'run-1' }] };
      },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  } as unknown as Db;
  return { db, inserted };
}

const input = { tenantId: 3, userId: 'u1', snapshotId: 's1', listingId: 'l1', harness: 'runtime' as never, payloadHash: 'abc' };
const env = {} as Env;

beforeEach(() => { h.check.mockReset(); h.dispatch.mockReset(); });

describe('ensureStageSandboxRun container-minutes gate', () => {
  it('regression: a refusal records the run as capped, carries the refusal code, and never dispatches', async () => {
    h.check.mockResolvedValue({ code: 'container_minutes_exhausted', plan: 'free', actions: ['upgrade', 'buy_credits'] });
    const { db, inserted } = fakeDb();
    await ensureStageSandboxRun(db, env, input);
    expect(h.check).toHaveBeenCalledWith(db, env, 3);
    expect(inserted).toEqual([expect.objectContaining({
      tenantId: 3, status: 'capped', payloadHash: 'abc', errorMessage: 'container_minutes_exhausted',
    })]);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it('with allowance or credits the run is queued and dispatched', async () => {
    h.check.mockResolvedValue(null);
    h.dispatch.mockResolvedValue(true);
    const { db, inserted } = fakeDb();
    await ensureStageSandboxRun(db, env, input);
    expect(inserted).toEqual([expect.objectContaining({ status: 'queued' })]);
    expect(h.dispatch).toHaveBeenCalledWith(env, { runId: 'run-1', tenantId: 3, projectId: null });
  });
});

/** Work that names no host goes to the hosts its submitter may use; a pinned host is someone's choice. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { HostCandidateRow } from './reaperRows';

const allowed = vi.hoisted(() => vi.fn(async (..._args: unknown[]): Promise<number[]> => [3]));
vi.mock('../llm/egressHosts', async (original) => ({
  ...(await original<typeof import('../llm/egressHosts')>()), hostIdsAllowedFor: allowed,
}));
vi.mock('../../infrastructure/database/connection', async (original) => ({
  ...(await original<typeof import('../../infrastructure/database/connection')>()), siblingDatabase: (_env: unknown, db: unknown) => db,
}));
vi.mock('./dispatchStrictPin', () => ({ strictPinnedPayload: async (_env: unknown, _db: unknown, _tenant: number, payload: string) => payload }));
vi.mock('./writeAheadAllowlist', async (original) => ({
  ...(await original<typeof import('./writeAheadAllowlist')>()), parseWriteAheadSupport: () => 1,
}));
vi.mock('./writeAheadIntents', () => ({
  loadWriteAheadRunState: async () => null, assessWriteAheadRunState: () => ({ safeToRedispatch: true }),
}));
vi.mock('./reaperCloudRequeue', () => ({ persistRequeuedFlag: async () => '{}' }));
vi.mock('../audit/toolAuditWrite', () => ({ insertToolAudit: async () => undefined }));

import { getDispatchTargets } from './hostDelivery';
import { failoverReason, redispatchHostRun } from './hostFailoverRedispatch';
import { broadcastTaskToHosts } from './taskBroadcast';

const sent: string[] = [];
const env = {
  AGENT_HOST_RELAY: { idFromName: (name: string) => name, get: (name: string) => ({ fetch: async () => { sent.push(name); return new Response('{}'); } }) },
} as unknown as Env;
const db = {} as Db;
beforeEach(() => { sent.length = 0; allowed.mockClear(); allowed.mockResolvedValue([3]); });

it('regression: a broadcast reaches the hosts its submitter may use', async () => {
  const run = { execution: { id: 9, toPlain: () => ({ id: 9 }) } as never, payload: '{}', task: { id: 1, title: 't', description: null } };
  expect(await broadcastTaskToHosts(env, db, 7, { ...run, submittedBy: 'u1' })).toEqual([{ agentHostId: 3, delivered: true }]);
  expect(allowed).toHaveBeenCalledWith(db, 7, 'u1');
  expect(sent).toEqual(['3']);
  await broadcastTaskToHosts(env, db, 7, run);
  expect(allowed).toHaveBeenLastCalledWith(db, 7, null);
});

it('a pinned host is used whoever registered it', async () => {
  const pinned = { select: () => ({ from: () => ({ where: async () => [{ id: 5 }] }) }) } as unknown as Db;
  expect(await getDispatchTargets(pinned, 7, 5)).toEqual([5]);
  expect(allowed).not.toHaveBeenCalled();
});

describe('failing over a stranded run', () => {
  const repo = { redispatchToHost: vi.fn(async () => undefined) };
  const row = { id: 42, tenant_id: 7, agent_host_id: 10, submitted_by: 'u1', payload: '{}', task_id: 1, task_title: 't' } as unknown as HostCandidateRow;

  it('regression: another host its submitter may use takes it, never the dead one', async () => {
    expect(await redispatchHostRun(env, db, repo as never, row)).toBe(true);
    expect(allowed).toHaveBeenCalledWith(db, 7, 'u1', { except: 10, limit: 1 });
    expect(sent).toEqual(['3']);
  });

  it('the run fails, and says why, when there is none', async () => {
    allowed.mockResolvedValue([]);
    expect(await redispatchHostRun(env, db, repo as never, row)).toBe(false);
    expect(failoverReason(row)).toContain('no other host that may take this run is online');
    expect(sent).toEqual([]);
  });
});

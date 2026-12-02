/**
 * AE-02 — the runtime doors write dispatch state only through the
 * SwimlaneCoordinator. The db handed to the router throws on ANY access, so a
 * direct `agent_dispatches` claim or status write would fail these requests.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketRunNotFoundError } from '../../application/swimlane/SwimlaneCoordinator';
import type { DispatchLite } from '../../application/swimlane/coordinatorStore';

const coordinator = {
  claimPullDispatch: vi.fn(),
  markDispatchRunning: vi.fn(),
};
let hostId: number | null = null;

vi.mock('../middleware/hostOrTenantAuth', () => ({
  hostOrTenantAuth: () => async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7);
    await next();
  },
  requestAgentHostId: () => hostId,
}));
vi.mock('../../application/swimlane/makeCoordinator', () => ({
  makeSwimlaneCoordinator: () => coordinator,
}));
vi.mock('../../application/repos/resolveDefaultRepo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/repos/resolveDefaultRepo')>()),
  resolveDefaultRepoForTask: async () => null,
}));

import { createAgentRuntimeRoutes } from './agentRuntimeRoutes';
import type { Db } from '../../infrastructure/database/connection';

const forbiddenDb = new Proxy({}, {
  get: (_t, prop) => { throw new Error(`direct db access outside the coordinator: ${String(prop)}`); },
}) as Db;

const claimed: DispatchLite = {
  id: 'd-1', tenantId: 7, ticketRunId: 'tr-1', swimlaneId: 's', assignmentId: null, taskId: 42,
  agentId: null, stageSeq: 1, role: 'dev', runtime: 'browser', target: null, model: 'm', input: 'do it',
  status: 'claimed', output: null, error: null, dependsOn: '[]', externalRef: 'tok', position: 0,
};

const post = (path: string) => createAgentRuntimeRoutes(forbiddenDb).request(path, { method: 'POST' }, {});

beforeEach(() => {
  hostId = null;
  coordinator.claimPullDispatch.mockReset();
  coordinator.markDispatchRunning.mockReset();
});

describe('POST /claim', () => {
  it('claims through the coordinator on the browser lane and returns the dispatch with its token', async () => {
    coordinator.claimPullDispatch.mockResolvedValue(claimed);
    const res = await post('/claim');
    expect(res.status).toBe(200);
    const body = await res.json() as { dispatch: Record<string, unknown> };

    expect(coordinator.claimPullDispatch).toHaveBeenCalledTimes(1);
    const [tenantId, runtime, token] = coordinator.claimPullDispatch.mock.calls[0]!;
    expect([tenantId, runtime]).toEqual([7, 'browser']);
    expect(body.dispatch).toMatchObject({
      dispatchId: 'd-1', claimToken: token, role: 'dev', model: 'm', input: 'do it', taskId: 42, ticketRunId: 'tr-1', repo: null,
    });
  });

  it('returns a null dispatch when the coordinator has nothing to claim', async () => {
    coordinator.claimPullDispatch.mockResolvedValue(null);
    const res = await post('/claim');
    expect(await res.json()).toEqual({ dispatch: null });
  });

  it('refuses a host key before touching the coordinator', async () => {
    hostId = 5;
    const res = await post('/claim');
    expect(res.status).toBe(409);
    expect(coordinator.claimPullDispatch).not.toHaveBeenCalled();
  });
});

describe('POST /:dispatchId/running', () => {
  it('marks running through the coordinator', async () => {
    coordinator.markDispatchRunning.mockResolvedValue(undefined);
    const res = await post('/d-1/running');
    expect(res.status).toBe(200);
    expect(coordinator.markDispatchRunning).toHaveBeenCalledWith('d-1', 7);
  });

  it('maps an unknown dispatch to 404', async () => {
    coordinator.markDispatchRunning.mockRejectedValue(new TicketRunNotFoundError());
    const res = await post('/nope/running');
    expect(res.status).toBe(404);
  });

  it('does not disguise any other failure as 404', async () => {
    coordinator.markDispatchRunning.mockRejectedValue(new Error('db down'));
    const res = await post('/d-1/running');
    expect(res.status).toBe(500);
  });
});

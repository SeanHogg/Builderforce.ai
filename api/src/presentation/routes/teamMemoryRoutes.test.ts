/**
 * /api/teams/memory with an `agentRef`: the summary becomes THAT agent's own memory (`agent` scope), and only for an
 * agent of the authenticated workspace — another workspace's agent is not found, and nothing is written or recalled.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const remember = vi.fn();
const recall = vi.fn();
const agentInTenant = vi.fn();
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7);
    c.set('userId', 'u-1');
    await next();
  },
}));
vi.mock('../../infrastructure/auth/agentHostAuth', () => ({ verifyAgentHostApiKey: vi.fn() }));
vi.mock('../../application/memory/memoryService', () => ({
  remember: (...a: unknown[]) => remember(...a),
  recall: (...a: unknown[]) => recall(...a),
}));
vi.mock('../../application/memory/teamMemoryFeed', () => ({
  listTeamMemoryEntries: vi.fn(async () => []),
  teamMemoryKey: (host: string, run: string) => `team:${host}:${run}`,
}));
vi.mock('../../application/agent/agentInTenant', () => ({ agentInTenant: (...a: unknown[]) => agentInTenant(...a) }));

import { Hono } from 'hono';
import { errorHandler } from '../middleware/errorHandler';
import { createTeamMemoryRoutes } from './teamMemoryRoutes';

const app = new Hono().route('/', createTeamMemoryRoutes({} as never) as never);
app.onError(errorHandler as never);
const post = (body: unknown) => app.request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, {} as never);
const run = { agentHostId: 'h1', runId: 'r1', summary: 'Shipped the pricing page.' };

beforeEach(() => {
  remember.mockReset().mockResolvedValue({ ok: true, key: 'team:h1:r1' });
  recall.mockReset().mockResolvedValue({ ok: true, query: 'pricing', entries: [{ key: 'k', content: 'c', scope: 'agent' }] });
  agentInTenant.mockReset().mockImplementation(async (_db: unknown, tenantId: number, ref: string) => tenantId === 7 && ref === 'agt_own');
});

describe('POST /api/teams/memory with agentRef', () => {
  it("stores the summary as the agent's own memory, the agent taken from the request only after the tenant check", async () => {
    const res = await post({ ...run, agentRef: 'agt_own' });
    expect(res.status).toBe(201);
    expect(agentInTenant).toHaveBeenCalledWith(expect.anything(), 7, 'agt_own');
    expect(remember).toHaveBeenCalledWith(expect.anything(), expect.anything(), { tenantId: 7, origin: 'on-prem', agentId: 'agt_own' }, expect.objectContaining({ key: 'team:h1:r1', scope: 'agent' }));
  });

  it("refuses another workspace's agent with 404 and writes nothing", async () => {
    const res = await post({ ...run, agentRef: 'agt_other_tenant' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'agent not found' });
    expect(remember).not.toHaveBeenCalled();
  });

  it('keeps the workspace-wide write when no agent is named', async () => {
    const res = await post(run);
    expect(res.status).toBe(201);
    expect(agentInTenant).not.toHaveBeenCalled();
    expect(remember).toHaveBeenCalledWith(expect.anything(), expect.anything(), { tenantId: 7, origin: 'on-prem' }, expect.objectContaining({ scope: 'tenant' }));
  });

  it('rejects a malformed agentRef', async () => {
    const res = await post({ ...run, agentRef: 'x'.repeat(65) });
    expect(res.status).toBe(400);
    expect(remember).not.toHaveBeenCalled();
  });
});

describe('GET /api/teams/memory/recall', () => {
  it("recalls through the agent's chain for an agent of the workspace", async () => {
    const res = await app.request('/recall?agentRef=agt_own&q=pricing&limit=3', { method: 'GET' }, {} as never);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ entries: [{ key: 'k', content: 'c', scope: 'agent' }] });
    expect(recall).toHaveBeenCalledWith(expect.anything(), expect.anything(), { tenantId: 7, agentId: 'agt_own' }, 'pricing', 3);
  });

  it("refuses another workspace's agent with 404 and recalls nothing", async () => {
    const res = await app.request('/recall?agentRef=agt_other_tenant&q=pricing', { method: 'GET' }, {} as never);
    expect(res.status).toBe(404);
    expect(recall).not.toHaveBeenCalled();
  });
});

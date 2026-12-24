import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const admit = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../../application/auth/containerRunTokens', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/auth/containerRunTokens')>()),
  admitContainerRun: admit.fn,
}));
vi.mock('../../application/training/trainingServices', () => ({ trainJobScopePorts: () => ({}) }));
vi.mock('./authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 1);
    await next();
  },
}));

const { trainJobTokenOrSession, trainJobOf } = await import('./trainJobTokenAuth');
const { TRAIN_JOB_TOKEN_TYPE } = await import('../../application/training/trainJobToken');

function app(opts: Parameters<typeof trainJobTokenOrSession>[0] = {}) {
  const router = new Hono();
  router.all('/api/*', trainJobTokenOrSession(opts) as never, (c: any) => c.json({ tenantId: c.get('tenantId'), job: trainJobOf(c), role: c.get('role') ?? null }));
  return router;
}

beforeEach(() => admit.fn.mockReset());

describe('trainJobTokenOrSession', () => {
  it('admits a scoped job token: the job tenant, a developer floor, and the job it acts for', async () => {
    admit.fn.mockResolvedValue({ kind: 'admitted', claims: { typ: TRAIN_JOB_TOKEN_TYPE, xt: 7, rid: 'job-1', iat: 0, exp: 0 }, db: {}, segmentId: 's' });
    const res = await app().request('/api/ide/training/job-1', { method: 'PUT', headers: { Authorization: 'Bearer t' } });
    expect(await res.json()).toEqual({ tenantId: 7, job: 'job-1', role: 'developer' });
    expect(admit.fn.mock.calls[0]![1]).toMatchObject({ typ: TRAIN_JOB_TOKEN_TYPE, method: 'PUT', path: '/api/ide/training/job-1', authorization: 'Bearer t' });
  });

  it('answers 403 for a job token outside its scope, never falling back to a session', async () => {
    admit.fn.mockResolvedValue({ kind: 'forbidden' });
    const res = await app().request('/api/models/artifacts', { method: 'POST', headers: { Authorization: 'Bearer t' } });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'run_token_forbidden' });
  });

  it('sends a request without a job token to the session gate, or 401s it where the endpoint is the job alone', async () => {
    admit.fn.mockResolvedValue({ kind: 'no_token' });
    expect(await (await app().request('/api/x')).json()).toEqual({ tenantId: 1, job: null, role: null });
    expect((await app({ sessionFallback: false }).request('/api/x')).status).toBe(401);
  });

  it('regression: never reads ?token= — the job token comes from the Authorization header only', async () => {
    admit.fn.mockResolvedValue({ kind: 'no_token' });
    await app().request('/api/ide/training/job-1/dataset?token=q');
    expect(admit.fn.mock.calls[0]![1].authorization).toBeUndefined();
    await app().request('/api/ide/training/job-1/dataset?token=q', { headers: { Authorization: 'Bearer h' } });
    expect(admit.fn.mock.calls[1]![1].authorization).toBe('Bearer h');
  });
});

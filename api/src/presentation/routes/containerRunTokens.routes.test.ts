/**
 * AUTH-G024 — the QA runner and the Stage Sandbox container call the API back with a
 * run-scoped capability token. `authMiddleware` read their old `claw:*` session tokens
 * as users (membership, revocation, terms) and refused them.
 *
 * These tests pin the new contract through the REAL routers and the REAL gates:
 *   - the token reaches the container's own endpoints, for ITS run, as ITS tenant;
 *   - it is refused (403) for another run and on every unrelated endpoint;
 *   - it is not a session anywhere else (the real `authMiddleware` refuses it);
 *   - a human bearer still goes to `authMiddleware`, unchanged.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  claimArgs: [] as unknown[],
  completeArgs: [] as unknown[],
}));

function fakeDb() {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.from = self;
  chain.where = self;
  chain.orderBy = self;
  chain.set = self;
  chain.limit = () => Promise.resolve(state.rows);
  chain.returning = () => Promise.resolve(state.rows);
  return { select: () => chain, update: () => chain };
}

vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => fakeDb(),
}));
vi.mock('../../infrastructure/auth/segmentResolver', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/auth/segmentResolver')>()),
  resolveSegment: async () => 'segment-1',
}));
vi.mock('../../application/marketplace/stageSandboxRuns', () => ({
  claimStageSandboxRunBundle: async (_db: unknown, args: unknown) => {
    state.claimArgs.push(args);
    return { harness: 'bundle' };
  },
  completeStageSandboxRun: async (_db: unknown, args: unknown) => {
    state.completeArgs.push(args);
    return true;
  },
}));

import { createQaRoutes } from './qaRoutes';
import { createStageSandboxRoutes } from './stageSandboxRoutes';
import { errorHandler } from '../middleware/errorHandler';
import { mintQaRunnerToken } from '../../application/qa/qaRunnerScope';
import { mintStageSandboxRunToken } from '../../application/marketplace/stageSandboxRunnerScope';

const ENV = { JWT_SECRET: 'test-secret' } as never;

function app(): Hono<HonoEnv> {
  const root = new Hono<HonoEnv>();
  root.onError(errorHandler);
  root.route('/api/qa', createQaRoutes(fakeDb() as never, {} as never, {} as never));
  root.route('/api/stage-sandbox-runs', createStageSandboxRoutes(fakeDb() as never));
  return root;
}

const call = (path: string, token: string, init: RequestInit = {}) =>
  app().request(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  }, ENV);

beforeEach(() => {
  state.rows = [];
  state.claimArgs = [];
  state.completeArgs = [];
});

describe('regression: QA runner token (AUTH-G024)', () => {
  it('PATCHes its own exploration, attributed to the token tenant', async () => {
    state.rows = [{ id: 'e1', status: 'running' }];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/e1', token, { method: 'PATCH', body: JSON.stringify({ zonesExplored: 3 }) });
    expect(res.status).toBe(200);
  });

  it('is refused (403) for another exploration, on every runner endpoint', async () => {
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const patch = await call('/api/qa/explorations/e2', token, { method: 'PATCH', body: '{}' });
    const findings = await call('/api/qa/explorations/e2/findings', token, { method: 'POST', body: '{"findings":[]}' });
    const shot = await call('/api/qa/explorations/e2/screenshot', token, { method: 'POST', body: 'x' });
    const claim = await call('/api/qa/explorations/claim', token, { method: 'POST', body: JSON.stringify({ explorationId: 'e2' }) });
    expect([patch.status, findings.status, shot.status, claim.status]).toEqual([403, 403, 403, 403]);
  });

  it('may not claim "the oldest queued" — the claim must name its own exploration', async () => {
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/claim', token, { method: 'POST', body: '{}' });
    expect(res.status).toBe(403);
  });

  it('claims its own exploration (reaches the handler)', async () => {
    state.rows = []; // nothing queued → handler answers { exploration: null }
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/claim', token, { method: 'POST', body: JSON.stringify({ explorationId: 'e1' }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ exploration: null });
  });

  it('reads the secret only of the credential its exploration was planned with', async () => {
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    state.rows = []; // no exploration row with that (id, tenant, credential) → refused
    const other = await call('/api/qa/credentials/c-other/secret', token);
    expect(other.status).toBe(403);
  });

  it('is refused on every human endpoint of the same router', async () => {
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    for (const [method, path] of [
      ['GET', '/api/qa/flows'],
      ['GET', '/api/qa/explorations'],
      ['GET', '/api/qa/explorations/e1'],
      ['POST', '/api/qa/explorations'],
      ['GET', '/api/qa/projects/1/credentials'],
      ['DELETE', '/api/qa/credentials/c1'],
    ] as const) {
      const res = await call(path, token, { method, ...(method === 'POST' ? { body: '{}' } : {}) });
      expect(res.status, `${method} ${path}`).toBe(403);
    }
  });

  it('is not a session on any authMiddleware route (the real gate refuses it)', async () => {
    const qa = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const root = new Hono<HonoEnv>();
    root.onError(errorHandler);
    const { authMiddleware } = await import('../middleware/authMiddleware');
    root.get('/api/unrelated', authMiddleware, (c) => c.json({ ok: true }));
    const res = await root.request('/api/unrelated', { headers: { Authorization: `Bearer ${qa}` } }, ENV);
    expect(res.status).toBe(401);
  });

  it('a Stage Sandbox token is not a QA runner token', async () => {
    const stage = await mintStageSandboxRunToken(ENV, { tenantId: 5, runId: 'e1' });
    const res = await call('/api/qa/explorations/e1', stage, { method: 'PATCH', body: '{}' });
    expect(res.status).toBe(401);
  });

  it('a forged / bad bearer still lands on authMiddleware (401), as a human token would', async () => {
    const res = await call('/api/qa/flows', 'not-a-jwt');
    expect(res.status).toBe(401);
  });
});

describe('regression: Stage Sandbox runner token (AUTH-G024)', () => {
  it('claims its own run, scoped to the token tenant', async () => {
    const token = await mintStageSandboxRunToken(ENV, { tenantId: 9, runId: 'r1' });
    const res = await call('/api/stage-sandbox-runs/r1/claim', token);
    expect(res.status).toBe(200);
    expect(state.claimArgs).toEqual([{ runId: 'r1', tenantId: 9 }]);
  });

  it('reports its own run result', async () => {
    const token = await mintStageSandboxRunToken(ENV, { tenantId: 9, runId: 'r1' });
    const res = await call('/api/stage-sandbox-runs/r1', token, { method: 'PATCH', body: JSON.stringify({ status: 'passed' }) });
    expect(res.status).toBe(200);
    expect(state.completeArgs).toMatchObject([{ runId: 'r1', tenantId: 9, status: 'passed' }]);
  });

  it('is refused (403) for another run, and nothing is claimed or completed', async () => {
    const token = await mintStageSandboxRunToken(ENV, { tenantId: 9, runId: 'r1' });
    const claim = await call('/api/stage-sandbox-runs/r2/claim', token);
    const patch = await call('/api/stage-sandbox-runs/r2', token, { method: 'PATCH', body: '{}' });
    expect([claim.status, patch.status]).toEqual([403, 403]);
    expect(state.claimArgs).toEqual([]);
    expect(state.completeArgs).toEqual([]);
  });

  it('a QA runner token is not a Stage Sandbox token', async () => {
    const qa = await mintQaRunnerToken(ENV, { tenantId: 9, explorationId: 'r1' });
    const res = await call('/api/stage-sandbox-runs/r1/claim', qa);
    expect(res.status).toBe(401);
  });
});

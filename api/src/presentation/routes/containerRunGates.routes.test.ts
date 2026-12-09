/**
 * AUTH-G024 / AUTH-G025 — the run-token gates, through the REAL routers and gates.
 *
 *   - B1  the Stage Sandbox router is mounted ABOVE the listings router, so the run token
 *         reaches `/sandbox/:runId/claim` instead of dying on the listings `authMiddleware`;
 *   - I1  run state is revocation: a finished run's token is refused, a terminal sandbox
 *         run cannot be overwritten;
 *   - I2  the sandbox router is run-token-only: a human session is refused;
 *   - I3  the credential-secret audit names the run when the runner read it;
 *   - G025 the claim mints the QA agent's session only for the runner's own self-test
 *         claim, and the terminal PATCH revokes it.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  returning: null as unknown[] | null,
  claimArgs: [] as unknown[],
  audits: [] as Array<{ event: string; actor: string | null; opts: Record<string, unknown> }>,
  issued: [] as unknown[],
  revoked: [] as unknown[],
  sets: [] as Array<Record<string, unknown>>,
  issueFails: false,
}));

function fakeDb() {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.from = self;
  chain.where = self;
  chain.orderBy = self;
  chain.set = (values: Record<string, unknown>) => { state.sets.push(values); return chain; };
  chain.limit = () => Promise.resolve(state.rows);
  chain.returning = () => Promise.resolve(state.returning ?? state.rows);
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
vi.mock('../../infrastructure/audit/adminAudit', () => ({
  writeAdminAudit: async (_db: unknown, event: string, actor: string | null, opts: Record<string, unknown>) => {
    state.audits.push({ event, actor, opts });
  },
}));
vi.mock('../../infrastructure/auth/MfaService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/auth/MfaService')>()),
  decryptSecretFromStorage: async () => 'pw',
}));
// A header-driven stand-in for the SESSION branch only: `x-test-role` makes the request a signed-in
// member at that role; without it the real authMiddleware runs (run tokens never reach it anyway).
vi.mock('../middleware/authMiddleware', async (importOriginal) => {
  const real = await importOriginal<typeof import('../middleware/authMiddleware')>();
  return {
    ...real,
    authMiddleware: async (c: { req: { header(n: string): string | undefined }; set(k: string, v: unknown): void }, next: () => Promise<void>) => {
      const role = c.req.header('x-test-role');
      if (!role) return real.authMiddleware(c as never, next);
      c.set('tenantId', 5);
      c.set('role', role);
      c.set('userId', 'u1');
      await next();
    },
  };
});
vi.mock('../../application/workflow/eventTriggers', () => ({ fireEventTriggers: async () => undefined }));
vi.mock('../../application/qa/issueQaSelfTestSession', () => ({
  issueQaSelfTestSession: async (_db: unknown, _env: unknown, args: unknown) => {
    if (state.issueFails) throw new Error('mint failed');
    state.issued.push(args);
    return { webToken: 'w', tenantToken: 't', user: { id: 'u', email: 'e' }, tenant: { id: 5, name: 'T' }, appBaseUrl: 'https://app.test', ttlSeconds: 5400 };
  },
  revokeQaAgentSession: async (_db: unknown, _env: unknown, args: unknown) => {
    state.revoked.push(args);
  },
}));
vi.mock('../../application/marketplace/stageSandboxRuns', () => ({
  claimStageSandboxRunBundle: async (_db: unknown, args: unknown) => {
    state.claimArgs.push(args);
    return { harness: 'bundle' };
  },
  completeStageSandboxRun: async () => true,
}));

import { createQaRoutes } from './qaRoutes';
import { createStageSandboxRoutes } from './stageSandboxRoutes';
import { createCreationListingRoutes } from './creationListingRoutes';
import { errorHandler } from '../middleware/errorHandler';
import { signJwt } from '../../infrastructure/auth/JwtService';
import { TenantRole } from '../../domain/shared/types';
import { mintQaRunnerToken } from '../../application/qa/qaRunnerScope';
import { mintStageSandboxRunToken } from '../../application/marketplace/stageSandboxRunnerScope';

const ENV = { JWT_SECRET: 'test-secret' } as never;
const CTX = { waitUntil: () => undefined, passThroughOnException: () => undefined } as never;

/** The listings router mounted where production mounts it, with the sandbox router ABOVE it. */
function app(): Hono<HonoEnv> {
  const root = new Hono<HonoEnv>();
  root.onError(errorHandler);
  root.route('/api/qa', createQaRoutes(fakeDb() as never, {} as never, {} as never));
  root.route('/api/stage-sandbox-runs', createStageSandboxRoutes(fakeDb() as never));
  root.route('/api/creation-listings', createCreationListingRoutes(fakeDb() as never));
  return root;
}

const call = (path: string, token: string, init: RequestInit = {}) =>
  app().request(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  }, ENV, CTX);

beforeEach(() => {
  state.rows = [];
  state.returning = null;
  state.claimArgs = [];
  state.audits = [];
  state.issued = [];
  state.revoked = [];
  state.sets = [];
  state.issueFails = false;
});

describe('regression: the sandbox router has its own mount, outside the listings namespace (B1)', () => {
  it('the run token reaches /:runId/claim with both routers mounted as in production', async () => {
    const token = await mintStageSandboxRunToken(ENV, { tenantId: 9, runId: 'r1' });
    const res = await call('/api/stage-sandbox-runs/r1/claim', token);
    expect(res.status).toBe(200);
    expect(state.claimArgs).toEqual([{ runId: 'r1', tenantId: 9 }]);
  });

  it('the composition root mounts the sandbox runs OUTSIDE /api/creation-listings', () => {
    const src = readFileSync(fileURLToPath(new URL('../../composition/mountBoardsAndRepoRoutes.ts', import.meta.url).href), 'utf8');
    expect(src).toContain("app.route('/api/stage-sandbox-runs'");
    expect(src).not.toContain("app.route('/api/creation-listings/sandbox'");
    expect(src).toContain("app.route('/api/creation-listings',");
  });

  it('regression: a listing with the slug "sandbox" reaches the listings router, not the sandbox router', async () => {
    const human = await signJwt({ sub: 'u1', tid: 9, role: TenantRole.OWNER }, 'test-secret');
    const token = await mintStageSandboxRunToken(ENV, { tenantId: 9, runId: 'r1' });
    // The old nested mount answered this with the sandbox router's run-token-only 401/claim.
    const asHuman = await call('/api/creation-listings/sandbox', human);
    expect(asHuman.status).not.toBe(401);
    const asRun = await call('/api/creation-listings/sandbox/r1/claim', token);
    expect(state.claimArgs).toEqual([]);
    expect(asRun.status).not.toBe(200);
  });
});

describe('regression: the sandbox router is run-token-only (I2)', () => {
  it('a human session is refused and nothing is claimed', async () => {
    const human = await signJwt({ sub: 'u1', tid: 9, role: TenantRole.OWNER }, 'test-secret');
    const claim = await call('/api/stage-sandbox-runs/r1/claim', human);
    const patch = await call('/api/stage-sandbox-runs/r1', human, { method: 'PATCH', body: '{}' });
    expect([claim.status, patch.status]).toEqual([401, 401]);
    expect(state.claimArgs).toEqual([]);
  });

  it('a request with no bearer at all is refused', async () => {
    const res = await app().request('/api/stage-sandbox-runs/r1/claim', {}, ENV, CTX);
    expect(res.status).toBe(401);
  });
});

describe('regression: a finished run\'s token is refused (I1)', () => {
  it.each(['passed', 'failed', 'error'])('a %s exploration takes no PATCH, findings or screenshot', async (status) => {
    state.rows = [{ id: 'e1', status }];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const patch = await call('/api/qa/explorations/e1', token, { method: 'PATCH', body: JSON.stringify({ status: 'passed' }) });
    const findings = await call('/api/qa/explorations/e1/findings', token, { method: 'POST', body: '{"findings":[]}' });
    const shot = await call('/api/qa/explorations/e1/screenshot', token, { method: 'POST', body: 'x' });
    expect([patch.status, findings.status, shot.status]).toEqual([403, 403, 403]);
  });
});

describe('regression: the runner\'s secret read is audited as the run (I3)', () => {
  it('records the exploration and the qa-runner actor when the run token read the credential', async () => {
    state.rows = [{ id: 'c1', status: 'running', credentialId: 'c1', secretEnc: 'enc', username: 'persona', loginUrl: null, loginSelectors: null }];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/credentials/c1/secret', token);
    expect(res.status).toBe(200);
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({
      event: 'QA_CREDENTIAL_SECRET_VIEWED',
      actor: null,
      opts: { tenantId: 5, metadata: { credentialId: 'c1', explorationId: 'e1', actor: 'qa-runner' } },
    });
  });
});

describe('regression: the self-test session is minted at claim and revoked at the end (AUTH-G025)', () => {
  const running = { id: 'e1', status: 'running', credentialId: null, projectId: null, targetId: null, plan: '[]', heatBudget: 20 };

  it('mints for the runner\'s own claim that just transitioned the run, and returns the bundle', async () => {
    state.rows = [running];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/claim', token, { method: 'POST', body: JSON.stringify({ explorationId: 'e1' }) });
    expect(res.status).toBe(200);
    expect(state.issued).toHaveLength(1);
    expect(state.issued[0]).toMatchObject({ tenantId: 5, exploration: { id: 'e1', credentialId: null, projectId: null } });
    expect((await res.json() as { selfTest: { appBaseUrl: string } }).selfTest.appBaseUrl).toBe('https://app.test');
  });

  it('a re-claim of a running row (no transition) returns selfTest null and mints nothing', async () => {
    state.rows = [running];
    state.returning = []; // the conditional queued → running update matches nothing
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/claim', token, { method: 'POST', body: JSON.stringify({ explorationId: 'e1' }) });
    expect(res.status).toBe(200);
    expect(state.issued).toEqual([]);
    expect((await res.json() as { selfTest: unknown }).selfTest).toBeNull();
  });

  it('a terminal PATCH revokes the exploration\'s self-test session', async () => {
    state.rows = [{ id: 'e1', status: 'running', agentSessionId: 'sid-1', projectId: null, findingsCount: 0 }];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/e1', token, { method: 'PATCH', body: JSON.stringify({ status: 'passed' }) });
    expect(res.status).toBe(200);
    expect(state.revoked).toEqual([{ tenantId: 5, agentSessionId: 'sid-1' }]);
  });

  it('a progress PATCH (not terminal) revokes nothing', async () => {
    state.rows = [{ id: 'e1', status: 'running', agentSessionId: 'sid-1' }];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/e1', token, { method: 'PATCH', body: JSON.stringify({ zonesExplored: 2 }) });
    expect(res.status).toBe(200);
    expect(state.revoked).toEqual([]);
  });

  it('regression: a session that cannot be minted closes the exploration as error and answers 500', async () => {
    state.rows = [running];
    state.issueFails = true;
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/claim', token, { method: 'POST', body: JSON.stringify({ explorationId: 'e1' }) });
    expect(res.status).toBe(500);
    expect(state.sets.some((s) => s.status === 'error' && typeof s.errorMessage === 'string' && s.finishedAt instanceof Date)).toBe(true);
  });
});

describe('regression: the runner endpoints need DEVELOPER for a session caller (AUTH-G025)', () => {
  const claimBody = JSON.stringify({ explorationId: 'e1' });
  const endpoints = [
    ['POST', '/api/qa/explorations/claim', claimBody],
    ['POST', '/api/qa/explorations/e1/screenshot', 'x'],
    ['POST', '/api/qa/explorations/e1/findings', '{"findings":[]}'],
    ['PATCH', '/api/qa/explorations/e1', '{}'],
  ] as const;
  const asRole = (role: string, method: string, path: string, body: string) =>
    call(path, 'session-placeholder', { method, body, headers: { 'x-test-role': role } });

  it.each([TenantRole.VIEWER])('a %s session (the QA service account is one) is refused on every one', async (role) => {
    state.rows = [{ id: 'e1', status: 'running', credentialId: null, projectId: null }];
    for (const [method, path, body] of endpoints) {
      expect((await asRole(role, method, path, body)).status, `${method} ${path}`).toBe(403);
    }
    expect(state.issued).toEqual([]);
  });

  it('a developer session is allowed (and a claim by a person mints no self-test session)', async () => {
    state.rows = [{ id: 'e1', status: 'running', credentialId: null, projectId: null, targetId: null, plan: '[]', heatBudget: 20 }];
    expect((await asRole(TenantRole.DEVELOPER, 'PATCH', '/api/qa/explorations/e1', '{"zonesExplored":1}')).status).toBe(200);
    expect((await asRole(TenantRole.DEVELOPER, 'POST', '/api/qa/explorations/claim', claimBody)).status).toBe(200);
    expect(state.issued).toEqual([]);
  });

  it('the run token is allowed for its own run', async () => {
    state.rows = [{ id: 'e1', status: 'running' }];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/e1', token, { method: 'PATCH', body: '{"zonesExplored":1}' });
    expect(res.status).toBe(200);
  });
});

describe('regression: the live self-test session id is never returned (AUTH-G025)', () => {
  const row = { id: 'e1', status: 'running', agentSessionId: 'sid-secret', plan: '[]', heatZones: '[]', projectId: null, findingsCount: 0 };

  it('GET /explorations/:id omits agentSessionId', async () => {
    state.rows = [row];
    const res = await call('/api/qa/explorations/e1', 'session-placeholder', { headers: { 'x-test-role': TenantRole.VIEWER } });
    expect(res.status).toBe(200);
    const body = await res.json() as { exploration: Record<string, unknown> };
    expect(body.exploration).not.toHaveProperty('agentSessionId');
    expect(JSON.stringify(body)).not.toContain('sid-secret');
  });

  it('PATCH /explorations/:id omits it from the updated row too', async () => {
    state.rows = [row];
    const token = await mintQaRunnerToken(ENV, { tenantId: 5, explorationId: 'e1' });
    const res = await call('/api/qa/explorations/e1', token, { method: 'PATCH', body: '{"zonesExplored":2}' });
    expect(JSON.stringify(await res.json())).not.toContain('sid-secret');
  });
});

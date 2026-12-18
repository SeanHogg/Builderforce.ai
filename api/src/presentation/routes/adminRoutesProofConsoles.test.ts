/**
 * UX-G008 — the Wizard-of-Oz queue and the pilot report are admin-only.
 * The REAL superAdminMiddleware gates them (JWT + DB flag are stubbed at their seams): anonymous and
 * non-admin callers are refused before the application read runs; a superadmin gets the console.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const mocks = vi.hoisted(() => ({
  payload: {} as Record<string, unknown>,
  isSuperadmin: true,
  loadQueueConsole: vi.fn(),
  loadPilotConsole: vi.fn(),
  auditAdmin: vi.fn(),
}));

vi.mock('../../infrastructure/auth/JwtService', () => ({ verifyWebJwt: vi.fn(async () => mocks.payload) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({}) }));
vi.mock('../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: vi.fn(async () => mocks.isSuperadmin) }));
vi.mock('../../application/legal/termsAcceptance', () => ({ checkTermsAcceptance: vi.fn(async () => ({ needsAcceptance: false })) }));
vi.mock('../../application/admin/adminProofConsoles', () => ({
  loadQueueConsole: mocks.loadQueueConsole,
  loadPilotConsole: mocks.loadPilotConsole,
}));
vi.mock('./adminRouteAudit', () => ({ auditAdmin: mocks.auditAdmin }));

import type { HonoEnv } from '../../env';
import { superAdminMiddleware } from '../middleware/superAdminMiddleware';
import { errorHandler } from '../middleware/errorHandler';
import { createAdminProofConsoleRoutes } from './adminRoutesProofConsoles';

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as never;

/** The same composition `createAdminRoutes` uses: the superadmin gate, then the area router. */
function get(path: string, headers: Record<string, string> = {}) {
  const app = new Hono<HonoEnv>();
  app.onError(errorHandler as never);
  app.use('*', superAdminMiddleware);
  app.route('/', createAdminProofConsoleRoutes());
  return app.request(path, { headers }, { JWT_SECRET: 's' } as never, ctx);
}

const PATHS = ['/proof-consoles/queue', '/proof-consoles/pilot'];

beforeEach(() => {
  mocks.payload = { sub: 'sa-1', sa: true };
  mocks.isSuperadmin = true;
  mocks.loadQueueConsole.mockReset().mockResolvedValue({ waiting: 1, rows: [{ email: 'a@b.co' }] });
  mocks.loadPilotConsole.mockReset().mockResolvedValue({ responses: 1, rows: [{ who: 'a@b.co' }] });
  mocks.auditAdmin.mockReset().mockResolvedValue(undefined);
});

describe('regression: proof consoles are admin-only (UX-G008)', () => {
  it.each(PATHS)('%s refuses an unauthenticated request and reads nothing', async (path) => {
    const res = await get(path);
    expect(res.status).toBe(401);
    expect(mocks.loadQueueConsole).not.toHaveBeenCalled();
    expect(mocks.loadPilotConsole).not.toHaveBeenCalled();
  });

  it.each(PATHS)('%s refuses a signed-in non-admin (no `sa` claim) and reads nothing', async (path) => {
    mocks.payload = { sub: 'u-1' };
    const res = await get(path, { Authorization: 'Bearer t' });
    expect(res.status).toBe(403);
    expect(mocks.loadQueueConsole).not.toHaveBeenCalled();
    expect(mocks.loadPilotConsole).not.toHaveBeenCalled();
  });

  it.each(PATHS)('%s refuses a demoted admin whose token still carries `sa`', async (path) => {
    mocks.isSuperadmin = false;
    expect((await get(path, { Authorization: 'Bearer t' })).status).toBe(403);
    expect(mocks.loadQueueConsole).not.toHaveBeenCalled();
  });

  it('serves the queue to a superadmin and audits the read', async () => {
    const res = await get('/proof-consoles/queue', { Authorization: 'Bearer t' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ waiting: 1 });
    expect(mocks.auditAdmin.mock.calls[0]![1]).toBe('PROOF_CONSOLE_VIEWED');
  });

  it('serves the pilot report to a superadmin and audits the read', async () => {
    const res = await get('/proof-consoles/pilot', { Authorization: 'Bearer t' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ responses: 1 });
    expect(mocks.auditAdmin.mock.calls[0]![1]).toBe('PROOF_CONSOLE_VIEWED');
  });

  it('is mounted under the superadmin composer, which applies the gate to every area router', () => {
    const composer = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'adminRoutes.ts'), 'utf8');
    expect(composer).toContain("router.use('*', superAdminMiddleware)");
    expect(composer).toContain('createAdminProofConsoleRoutes()');
  });
});

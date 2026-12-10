/**
 * `GET|PUT /api/creation-sessions/:id/schedule/cursors` — the runtime scheduler's cursors, the
 * cloud schedule host's store. Pins the ownership check (the same `runner` board-role gate the
 * schedule PUT uses: no access, or a role below `runner`, is a 404 and nothing is written), the
 * body validation and size cap (400, nothing written), and the tenant-scoped write.
 */
import type { Context, Next } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const VIEWER_TENANT = 7;
const BOARD_TENANT = 42;
const USER = 'user-1';
const SESSION_ID = '11111111-2222-4333-8444-555555555555';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: Context, next: Next) => {
    c.set('tenantId', VIEWER_TENANT);
    c.set('userId', USER);
    await next();
  },
}));

vi.mock('../middleware/featureGate', () => ({
  requireFeature: vi.fn(async () => null),
  tenantHasFeature: vi.fn(async () => true),
}));

vi.mock('../../application/schedule/armSessionSchedule', () => ({
  armSessionSchedule: vi.fn(async () => ({ armed: false, nextRunAt: null })),
}));

const resolveSessionAccess = vi.fn();
vi.mock('../../application/creation/sessionAccess', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/creation/sessionAccess')>()),
  resolveSessionAccess: (...args: unknown[]) => resolveSessionAccess(...args),
}));

const saveScheduleCursors = vi.fn();
vi.mock('../../application/schedule/sessionScheduleStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/schedule/sessionScheduleStore')>()),
  saveScheduleCursors: (...args: unknown[]) => saveScheduleCursors(...args),
}));

const { createSessionScheduleRoutes } = await import('./sessionScheduleRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

const DB = { tag: 'db' };
const KEY = 'bfwc.schedule.["[\\"p1\\",\\"production\\"]","job:nightly","0badf00d"]';

async function send(method: 'GET' | 'PUT', body?: unknown, sessionId = SESSION_ID) {
  const router = createSessionScheduleRoutes(DB as never);
  router.onError(errorHandler);
  const res = await router.request(
    `/${sessionId}/schedule/cursors`,
    { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    {},
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const access = (role: string, scheduleCursors: unknown = null) => ({ session: { id: SESSION_ID, tenantId: BOARD_TENANT, scheduleCursors }, role });

beforeEach(() => {
  resolveSessionAccess.mockReset();
  saveScheduleCursors.mockReset();
  saveScheduleCursors.mockResolvedValue(undefined);
  resolveSessionAccess.mockResolvedValue(access('runner'));
});

describe('GET /:id/schedule/cursors', () => {
  it('answers the stored cursors, dropping malformed entries', async () => {
    resolveSessionAccess.mockResolvedValue(access('owner', { [KEY]: 1_700_000_000_000, bad: 'x', neg: -1 }));
    const { status, body } = await send('GET');
    expect(status).toBe(200);
    expect(body).toEqual({ cursors: { [KEY]: 1_700_000_000_000 } });
    expect(resolveSessionAccess).toHaveBeenCalledWith(DB, SESSION_ID, VIEWER_TENANT, USER, {}, expect.anything());
  });

  it('answers an empty map when none were ever kept', async () => {
    expect((await send('GET')).body).toEqual({ cursors: {} });
  });

  it('refuses a member below runner, and a session without access, as 404', async () => {
    resolveSessionAccess.mockResolvedValue(access('editor', { [KEY]: 1 }));
    expect((await send('GET')).status).toBe(404);
    resolveSessionAccess.mockResolvedValue(null);
    expect((await send('GET')).status).toBe(404);
  });

  it('refuses a malformed session id without resolving access', async () => {
    expect((await send('GET', undefined, 'not-a-uuid')).status).toBe(404);
    expect(resolveSessionAccess).not.toHaveBeenCalled();
  });
});

describe('PUT /:id/schedule/cursors', () => {
  it("replaces the cursors on the BOARD's tenant", async () => {
    const { status, body } = await send('PUT', { cursors: { [KEY]: 1_700_000_000_000 } });
    expect(status).toBe(200);
    expect(body).toEqual({ cursors: { [KEY]: 1_700_000_000_000 } });
    expect(saveScheduleCursors).toHaveBeenCalledWith(DB, { tenantId: BOARD_TENANT, sessionId: SESSION_ID }, { [KEY]: 1_700_000_000_000 });
  });

  it('refuses a caller without the runner role: 404, nothing written', async () => {
    resolveSessionAccess.mockResolvedValue(access('viewer'));
    expect((await send('PUT', { cursors: { [KEY]: 1 } })).status).toBe(404);
    resolveSessionAccess.mockResolvedValue(null);
    expect((await send('PUT', { cursors: { [KEY]: 1 } })).status).toBe(404);
    expect(saveScheduleCursors).not.toHaveBeenCalled();
  });

  it.each([
    ['no cursors', {}],
    ['a non-number cursor', { cursors: { [KEY]: 'soon' } }],
    ['a negative cursor', { cursors: { [KEY]: -5 } }],
    ['a fractional cursor', { cursors: { [KEY]: 1.5 } }],
    ['an empty key', { cursors: { '': 1 } }],
    ['an over-long key', { cursors: { ['k'.repeat(513)]: 1 } }],
    ['too many cursors', { cursors: Object.fromEntries(Array.from({ length: 257 }, (_, i) => [`k${i}`, i])) }],
  ])('rejects %s with 400, nothing written', async (_label, body) => {
    const res = await send('PUT', body);
    expect(res.status).toBe(400);
    expect(saveScheduleCursors).not.toHaveBeenCalled();
  });
});

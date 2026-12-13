/**
 * `GET|PUT /api/creation-sessions/:id/schedule` — the grants the session's app declares NOW (WC-G020): returned with the
 * schedule, and the check that a PUT approving grants carries the fingerprint of the set currently declared.
 */
import type { Context, Next } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { grantFingerprint } from '@builderforce/agent-workforce/grant-approval';

const USER = 'user-1';
const SESSION_ID = '11111111-2222-4333-8444-555555555555';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: Context, next: Next) => {
    c.set('tenantId', 7);
    c.set('userId', USER);
    await next();
  },
}));
vi.mock('../middleware/featureGate', () => ({
  requireFeature: vi.fn(async () => null),
  tenantHasFeature: vi.fn(async () => true),
}));
vi.mock('../../application/schedule/armSessionSchedule', () => ({
  armSessionSchedule: vi.fn(async () => ({ armed: true, nextRunAt: null })),
}));
vi.mock('../../application/workspace/sessionAppProject', () => ({ appProjectIdOfSession: vi.fn(async () => 9) }));
const declaredGrantsOf = vi.fn();
vi.mock('../../application/schedule/declaredGrants', () => ({ declaredGrantsOf: (...args: unknown[]) => declaredGrantsOf(...args) }));
const resolveSessionAccess = vi.fn();
vi.mock('../../application/creation/sessionAccess', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/creation/sessionAccess')>()),
  resolveSessionAccess: (...args: unknown[]) => resolveSessionAccess(...args),
}));
const saveSessionSchedule = vi.fn();
vi.mock('../../application/schedule/sessionScheduleStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/schedule/sessionScheduleStore')>()),
  saveSessionSchedule: (...args: unknown[]) => saveSessionSchedule(...args),
  loadObjectSchedules: async () => [],
}));

const { createSessionScheduleRoutes } = await import('./sessionScheduleRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

const grants = {
  name: 'g', autonomy: 'supervised',
  agents: [{ id: 'a', role: 'r', lead: false, executive: false, tools: [], externalTools: [], budget: {} }],
  externalActions: [], alwaysApprove: [], sources: [], ceiling: {},
};
const wider = { ...grants, autonomy: 'autonomous' };
const declared = { grants, fingerprint: grantFingerprint(grants as never) };
const schedule = { enabled: true, everyMinutes: 60, timezone: 'UTC' };

async function send(method: 'GET' | 'PUT', body?: unknown) {
  const router = createSessionScheduleRoutes({} as never);
  router.onError(errorHandler);
  const res = await router.request(`/${SESSION_ID}/schedule`, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, {});
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

beforeEach(() => {
  declaredGrantsOf.mockReset();
  saveSessionSchedule.mockReset();
  saveSessionSchedule.mockResolvedValue(undefined);
  resolveSessionAccess.mockReset();
  resolveSessionAccess.mockResolvedValue({ session: { id: SESSION_ID, tenantId: 42, schedule, scheduleNextRunAt: null, scheduleLastRun: null, scheduleGrantApproval: null }, role: 'runner' });
});

describe('declaredGrants on the schedule view', () => {
  it('GET returns what the app declares now, with its fingerprint', async () => {
    declaredGrantsOf.mockResolvedValue(declared);
    const { status, body } = await send('GET');
    expect(status).toBe(200);
    expect(body.declaredGrants.fingerprint).toBe(declared.fingerprint);
    expect(declaredGrantsOf.mock.calls[0]!.slice(2)).toEqual([42, SESSION_ID]);
  });
  it('GET returns null when the app declares no agents', async () => {
    declaredGrantsOf.mockResolvedValue(null);
    expect((await send('GET')).body.declaredGrants).toBeNull();
  });
  it('PUT returns the declared grants alongside the saved schedule', async () => {
    declaredGrantsOf.mockResolvedValue(declared);
    const { status, body } = await send('PUT', { schedule, grantApproval: { grants, fingerprint: declared.fingerprint } });
    expect(status).toBe(200);
    expect(body.declaredGrants.fingerprint).toBe(declared.fingerprint);
  });
});

describe('PUT /:id/schedule when the manifest changed under the owner', () => {
  it('regression: approving a set that is no longer the declared one is refused with 409 grants_changed, nothing written', async () => {
    declaredGrantsOf.mockResolvedValue({ grants: wider, fingerprint: grantFingerprint(wider as never) });
    const { status, body } = await send('PUT', { schedule, grantApproval: { grants, fingerprint: declared.fingerprint } });
    expect(status).toBe(409);
    expect(body.code).toBe('grants_changed');
    expect(body.declaredGrants.fingerprint).toBe(grantFingerprint(wider as never));
    expect(saveSessionSchedule).not.toHaveBeenCalled();
  });
  it('a save that approves nothing is never refused for a changed manifest', async () => {
    declaredGrantsOf.mockResolvedValue({ grants: wider, fingerprint: grantFingerprint(wider as never) });
    expect((await send('PUT', { schedule })).status).toBe(200);
    expect((await send('PUT', { schedule, grantApproval: null })).status).toBe(200);
  });
});

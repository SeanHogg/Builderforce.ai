/**
 * `GET|PUT /api/creation-sessions/:id/schedule` — grant pre-approval (WC-G020) and the folded-in object schedules
 * (WC-G023). The approval is validated and stamped on save (one grant model, agent-workforce `grantApproval.ts`); absent
 * keeps the stored one, null revokes it.
 */
import type { Context, Next } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { grantFingerprint } from '@builderforce/agent-workforce/grant-approval';

const USER = 'user-1';
const BOARD_TENANT = 42;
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
  armSessionSchedule: vi.fn(async () => ({ armed: true, nextRunAt: '2026-12-14T12:15:00.000Z' })),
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
const loadObjectSchedules = vi.fn();
vi.mock('../../application/schedule/sessionScheduleStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/schedule/sessionScheduleStore')>()),
  saveSessionSchedule: (...args: unknown[]) => saveSessionSchedule(...args),
  loadObjectSchedules: (...args: unknown[]) => loadObjectSchedules(...args),
}));

const { createSessionScheduleRoutes } = await import('./sessionScheduleRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

const grants = {
  name: 'g', autonomy: 'supervised',
  agents: [{ id: 'a', role: 'r', lead: false, executive: false, tools: [], externalTools: [], budget: {} }],
  externalActions: [], alwaysApprove: [], sources: [], ceiling: {},
};
const schedule = { enabled: true, everyMinutes: 60, timezone: 'UTC' };

async function send(method: 'GET' | 'PUT', body?: unknown) {
  const router = createSessionScheduleRoutes({} as never);
  router.onError(errorHandler);
  const res = await router.request(`/${SESSION_ID}/schedule`, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, {});
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

beforeEach(() => {
  resolveSessionAccess.mockReset();
  saveSessionSchedule.mockReset();
  loadObjectSchedules.mockReset();
  declaredGrantsOf.mockReset();
  declaredGrantsOf.mockResolvedValue({ grants, fingerprint: grantFingerprint(grants as never) });
  saveSessionSchedule.mockResolvedValue(undefined);
  loadObjectSchedules.mockResolvedValue([{ objectId: 'o1', title: 'Digest', schedule: { enabled: true, everyMinutes: 15, timezone: 'UTC' } }]);
  resolveSessionAccess.mockResolvedValue({ session: { id: SESSION_ID, tenantId: BOARD_TENANT, schedule, scheduleNextRunAt: null, scheduleLastRun: null, scheduleGrantApproval: null }, role: 'runner' });
});

describe('PUT /:id/schedule with a grant approval', () => {
  it('regression: a fingerprinted grant set is validated, stamped and stored with the schedule', async () => {
    const { status, body } = await send('PUT', { schedule, grantApproval: { grants, fingerprint: grantFingerprint(grants as never) } });
    expect(status).toBe(200);
    const saved = saveSessionSchedule.mock.calls[0]![1] as { grantApproval: { fingerprint: string; approvedBy: string } };
    expect(saved.grantApproval).toMatchObject({ fingerprint: grantFingerprint(grants as never), approvedBy: USER });
    expect(body.grantApproval.fingerprint).toBe(grantFingerprint(grants as never));
  });
  it('refuses a fingerprint that is not the declared set\'s: 409, nothing written', async () => {
    const { status, body } = await send('PUT', { schedule, grantApproval: { grants, fingerprint: 'deadbeefdeadbeef' } });
    expect(status).toBe(409);
    expect(body.code).toBe('grants_changed');
    expect(saveSessionSchedule).not.toHaveBeenCalled();
  });
  it('regression: an approval is refused when the server cannot read what the app declares (409 grants_unknown)', async () => {
    declaredGrantsOf.mockResolvedValue(null);
    const { status, body } = await send('PUT', { schedule, grantApproval: { grants, fingerprint: grantFingerprint(grants as never) } });
    expect(status).toBe(409);
    expect(body.code).toBe('grants_unknown');
    expect(saveSessionSchedule).not.toHaveBeenCalled();
  });
  it('regression: the stored approval holds the server\'s grants, never the client\'s copy', async () => {
    const forged = { ...grants, agents: [...grants.agents, { id: 'root', role: 'x', lead: true, executive: true, tools: ['*'], externalTools: [], budget: {} }] };
    await send('PUT', { schedule, grantApproval: { grants: forged, fingerprint: grantFingerprint(grants as never) } });
    const saved = saveSessionSchedule.mock.calls[0]![1] as { grantApproval: { grants: { agents: unknown[] } } };
    expect(saved.grantApproval.grants.agents).toHaveLength(1);
  });
  it('regression: a different member saving the schedule revokes the previous owner\'s approval', async () => {
    resolveSessionAccess.mockResolvedValue({ session: { id: SESSION_ID, tenantId: BOARD_TENANT, schedule, scheduleNextRunAt: null, scheduleLastRun: null, scheduleGrantApproval: null, scheduleSetBy: 'someone-else' }, role: 'runner' });
    await send('PUT', { schedule });
    expect((saveSessionSchedule.mock.calls[0]![1] as { grantApproval?: unknown }).grantApproval).toBeNull();
  });
  it('absent keeps the stored approval; null revokes it', async () => {
    await send('PUT', { schedule });
    expect((saveSessionSchedule.mock.calls[0]![1] as { grantApproval?: unknown }).grantApproval).toBeUndefined();
    await send('PUT', { schedule, grantApproval: null });
    expect((saveSessionSchedule.mock.calls[1]![1] as { grantApproval?: unknown }).grantApproval).toBeNull();
  });
});

describe('the schedule view folds in the object schedules', () => {
  it('GET lists the objects that run on their own, each with its next run', async () => {
    const { status, body } = await send('GET');
    expect(status).toBe(200);
    expect(body.objectSchedules).toHaveLength(1);
    expect(body.objectSchedules[0]).toMatchObject({ objectId: 'o1', title: 'Digest' });
    expect(typeof body.objectSchedules[0].nextRunAt).toBe('string');
  });
});

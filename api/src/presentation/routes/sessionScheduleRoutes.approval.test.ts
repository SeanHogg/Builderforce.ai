/**
 * `GET|PUT /api/creation-sessions/:id/schedule` — grant pre-approval (WC-G020) and the folded-in object schedules
 * (WC-G023). The approval is validated and stamped on save (one grant model, agent-workforce `grantApproval.ts`); absent
 * keeps the stored one, null revokes it.
 */
import type { Context, Next } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { grantFingerprint } from '@builderforce/agent-workforce/grant-approval';
import { objectScheduleFingerprint, objectsFingerprint } from '../../application/schedule/approvedObjectSchedules';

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
/** What the mocked `loadObjectSchedules` lists (see `beforeEach`), and the stamp the settings carry back for it. */
const listed = [{ objectId: 'o1', title: 'Digest', schedule: { enabled: true, everyMinutes: 15, timezone: 'UTC' } }];
const shownFingerprint = objectsFingerprint(listed as never);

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
  loadObjectSchedules.mockResolvedValue(listed);
  resolveSessionAccess.mockResolvedValue({ session: { id: SESSION_ID, tenantId: BOARD_TENANT, schedule, scheduleNextRunAt: null, scheduleLastRun: null, scheduleGrantApproval: null }, role: 'runner' });
});

describe('PUT /:id/schedule with a grant approval', () => {
  it('regression: a fingerprinted grant set is validated, stamped and stored with the schedule', async () => {
    const { status, body } = await send('PUT', { schedule, grantApproval: { fingerprint: grantFingerprint(grants as never) } });
    expect(status).toBe(200);
    const saved = saveSessionSchedule.mock.calls[0]![1] as { grantApproval: { fingerprint: string; approvedBy: string } };
    expect(saved.grantApproval).toMatchObject({ fingerprint: grantFingerprint(grants as never), approvedBy: USER });
    expect(body.grantApproval.fingerprint).toBe(grantFingerprint(grants as never));
  });
  it('refuses a fingerprint that is not the declared set\'s: 409, nothing written', async () => {
    const { status, body } = await send('PUT', { schedule, grantApproval: { fingerprint: 'deadbeefdeadbeef' } });
    expect(status).toBe(409);
    expect(body.code).toBe('grants_changed');
    expect(saveSessionSchedule).not.toHaveBeenCalled();
  });
  it('regression: an approval is refused when the server cannot read what the app declares (409 grants_unknown)', async () => {
    declaredGrantsOf.mockResolvedValue(null);
    const { status, body } = await send('PUT', { schedule, grantApproval: { fingerprint: grantFingerprint(grants as never) } });
    expect(status).toBe(409);
    expect(body.code).toBe('grants_unknown');
    expect(saveSessionSchedule).not.toHaveBeenCalled();
  });
  it('regression: the stored approval holds the server\'s grants, never the client\'s copy', async () => {
    const forged = { ...grants, agents: [...grants.agents, { id: 'root', role: 'x', lead: true, executive: true, tools: ['*'], externalTools: [], budget: {} }] };
    // A client that still sends a grant set alongside the fingerprint: the body schema drops it, only the server's is stored.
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

describe('inert object schedules are reported with a reason', () => {
  const access = (over: Record<string, unknown>) => ({ session: { id: SESSION_ID, tenantId: BOARD_TENANT, schedule: null, scheduleNextRunAt: null, scheduleLastRun: null, scheduleGrantApproval: null, ...over }, role: 'runner' });
  it('regression: stored object schedules with no armed alarm and another member as owner report "owner"', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: 'someone-else' }));
    expect((await send('GET')).body.objectSchedulesInert).toBe('owner');
  });
  it('with no owner at all they report "no_owner"', async () => {
    resolveSessionAccess.mockResolvedValue(access({}));
    expect((await send('GET')).body.objectSchedulesInert).toBe('no_owner');
  });
  it('an armed alarm with every object schedule approved reports nothing inert', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: USER, scheduleNextRunAt: new Date('2026-12-14T12:15:00.000Z'), scheduleApprovedObjects: { o1: objectScheduleFingerprint({ enabled: true, everyMinutes: 15, timezone: 'UTC' }) } }));
    expect((await send('GET')).body.objectSchedulesInert).toBeNull();
  });
  it('regression: an armed alarm does not make a card the owner never approved run — the owner is told it is pending approval', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: USER, scheduleNextRunAt: new Date('2026-12-14T12:15:00.000Z') }));
    expect((await send('GET')).body.objectSchedulesInert).toBe('pending_approval');
  });
  it('regression: another member viewing a card the owner never approved is told the owner must approve it', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: 'someone-else', scheduleNextRunAt: new Date('2026-12-14T12:15:00.000Z') }));
    expect((await send('GET')).body.objectSchedulesInert).toBe('owner');
  });
  it('regression: the owner saving the schedule with the shown fingerprint approves every object schedule the settings listed', async () => {
    await send('PUT', { schedule, objectsFingerprint: shownFingerprint });
    const saved = saveSessionSchedule.mock.calls[0]![1] as { approvedObjects: Record<string, string> };
    expect(Object.keys(saved.approvedObjects)).toEqual(['o1']);
  });
  it('saving makes the saver the owner and, with the shown list approved, arms — nothing is inert afterwards', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: 'someone-else' }));
    expect((await send('PUT', { schedule, objectsFingerprint: shownFingerprint })).body.objectSchedulesInert).toBeNull();
  });
  it('regression: a save that does not carry the fingerprint approves nothing, and a different member taking over inherits no approvals', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: 'someone-else', scheduleApprovedObjects: { o1: objectScheduleFingerprint({ enabled: true, everyMinutes: 15, timezone: 'UTC' }) } }));
    const { body } = await send('PUT', { schedule });
    expect((saveSessionSchedule.mock.calls[0]![1] as { approvedObjects: object }).approvedObjects).toEqual({});
    expect(body.objectSchedulesInert).toBe('pending_approval');
    expect(body.objectSchedules[0].approved).toBe(false);
  });
  it('regression: the owner saving without the fingerprint keeps the stored approvals untouched', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: USER }));
    await send('PUT', { schedule });
    expect((saveSessionSchedule.mock.calls[0]![1] as { approvedObjects?: object }).approvedObjects).toBeUndefined();
  });
  it('regression: a card added after the owner opened the settings is not approved in passing (409 objects_changed, nothing written)', async () => {
    const { status, body } = await send('PUT', { schedule, objectsFingerprint: 'stale-fingerprint' });
    expect(status).toBe(409);
    expect(body.code).toBe('objects_changed');
    expect(saveSessionSchedule).not.toHaveBeenCalled();
  });
  it('the view carries the fingerprint of the listed cards and each card\'s approved flag', async () => {
    const { body } = await send('GET');
    expect(body.objectsFingerprint).toBe(shownFingerprint);
    expect(body.objectSchedules[0].approved).toBe(false);
  });
  it('regression: not_armed — the owner, everything approved, nothing armed', async () => {
    resolveSessionAccess.mockResolvedValue(access({ scheduleSetBy: USER, scheduleApprovedObjects: { o1: objectScheduleFingerprint({ enabled: true, everyMinutes: 15, timezone: 'UTC' }) } }));
    expect((await send('GET')).body.objectSchedulesInert).toBe('not_armed');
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

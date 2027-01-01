/**
 * A session's agents end to end on real Postgres (PGlite, the whole schema): the real routes, use cases, board rewrite and
 * storage. What a mock could hide is proved here: that a refused call leaves the board's rows alone, whichever tool makes it, and
 * that the two rules the database enforces (one active run per agent, one row per event) hold.
 */
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', async () => (await import('./sessionAgents.mocks.test-util')).authMiddlewareMock);
vi.mock('../../application/storage/tenantStorageCap', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('./sessionAgents.mocks.test-util')).storageCapMock }));
vi.mock('../../application/schedule/armObjectSchedules', async () => (await import('./sessionAgents.mocks.test-util')).armSchedulesMock);
vi.mock('../../application/approval/approvalNotifier', async () => (await import('./sessionAgents.mocks.test-util')).approvalNotifierMock);
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

import {
  agentAssignments, approvals, creationSessionProjectLinks, executions, projects, runs, tasks, tenantMembers,
} from '../../infrastructure/database/schema';
import { decodeJwtPayload } from '../../infrastructure/auth/JwtService';
import { issueScheduledRunSession } from '../../application/schedule/scheduledRunSession';
import { AgentAssignmentService } from '../../application/agent/AgentAssignmentService';
import { applyApprovedCanvasEdit } from '../../application/canvas/agents/applyApprovedCanvasEdit';
import { removeAllSessionAgents } from '../../application/canvas/agents/sessionAgentAssignments';
import { canvasEditsWaitingByRun } from '../../application/approval/canvasEditRequests';
import { listSessionApprovals } from '../../application/approval/sessionApprovals';
import { readCanvasEditRequest } from '../../domain/approval/canvasEditApproval';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { CARD, OTHER, SEAT, SESSION, allowAll, attempts, db, env, inRun, makeRunner, n, save, send, statusOf, stored, tenantId, tool, who } from './sessionAgents.test-util';

describe('the session\'s agents', () => {
  it('saves one assignment per agent, and a later save replaces only what it names', async () => {
    expect(await save({ acceptance: [{ id: 'a', text: 'Adds up' }] })).toMatchObject({ status: 200, body: { agent: { agentRef: SEAT, savedBy: who('eddie') } } });
    expect(await send('olive', 'PUT', `/sessions/${SESSION}/agents`, { agentKind: 'builtin', agentRef: SEAT, model: 'm-1' })).toMatchObject({ status: 200 });
    const { body } = await send('victor', 'GET', `/sessions/${SESSION}/agents`);
    expect(body.agents).toMatchObject([{
      agentRef: SEAT, name: 'Finance', instructions: 'Fix the budget', model: 'm-1', access: allowAll, acceptance: [{ id: 'a', text: 'Adds up' }], savedBy: who('olive'),
    }]);
  });

  it('a new assignment with no access said may look and change nothing', async () => {
    await save({ access: undefined });
    await inRun();
    expect((await tool('canvas.board.read', {})).body).toMatchObject({ ok: true });
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } })).body).toMatchObject({ ok: false, code: 'access_denied' });
  });

  it('only an editor may change what an agent can do; a stranger learns nothing', async () => {
    expect((await save({}, 'victor')).status).toBe(404);
    expect((await send('victor', 'DELETE', `/sessions/${SESSION}/agents?agentRef=${SEAT}`)).status).toBe(404);
    expect((await send('nobody', 'GET', `/sessions/${SESSION}/agents`)).status).toBe(404);
    expect(await db.select().from(agentAssignments).where(eq(agentAssignments.tenantId, tenantId))).toEqual([]);
  });

  it('regression: an editor sets an agent up and may not run it', async () => {
    expect((await save()).status).toBe(200);
    expect((await send('eddie', 'POST', `/sessions/${SESSION}/agent-runs`, { agentRef: SEAT, runtime: { id: 'rt-1' } })).status).toBe(404);
    expect(await db.select().from(runs).where(eq(runs.tenantId, tenantId))).toEqual([]);
  });

  it('refuses an access it could not later read, and an agent that is not one', async () => {
    expect((await save({ access: { ...allowAll, default: 'everything' } })).status).toBe(400);
    expect((await save({ access: { ...allowAll, admin: true } })).status).toBe(400);
    expect((await save({ agentRef: 'seat:nobody' })).status).toBe(400);
  });

  it('regression: an assigned agent is served only inside a run', async () => {
    await save();
    const before = await stored();
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } })).body).toMatchObject({ ok: false, code: 'run_not_active' });
    expect((await tool('canvas.board.read', {})).body).toMatchObject({ ok: false, code: 'run_not_active' });
    expect(await stored()).toEqual(before);
  });

  it('a removed agent is out at once', async () => {
    await save();
    await inRun();
    expect((await tool('canvas.board.read', {})).body).toMatchObject({ ok: true });
    expect(await send('eddie', 'DELETE', `/sessions/${SESSION}/agents?agentRef=${SEAT}`)).toMatchObject({ status: 200, body: { removed: SEAT } });
    expect((await tool('canvas.board.read', {})).body).toMatchObject({ ok: false, code: 'not_assigned' });
    expect((await send('victor', 'GET', `/sessions/${SESSION}/agents`)).body.agents).toEqual([]);
  });

  it('a deleted session takes its agents with it and no other session\'s', async () => {
    await save();
    await new AgentAssignmentService(db).assign(tenantId, { agentKind: 'workforce', agentRef: 'agent-1', scope: 'canvas', scopeId: crypto.randomUUID() });
    expect(await removeAllSessionAgents(db, tenantId, SESSION)).toBe(1);
    expect(await db.select().from(agentAssignments).where(eq(agentAssignments.tenantId, tenantId))).toHaveLength(1);
  });
});

describe('an agent denied edit on an object', () => {
  it('regression: cannot change its stored row, or its connections, through any tool', async () => {
    await save({ access: { ...allowAll, objects: { [CARD]: 'read' } } });
    await inRun();
    const before = await stored();
    for (const [name, args] of attempts()) {
      expect({ name, args, ...(await tool(name, args)).body }).toMatchObject({ ok: false, code: 'access_denied' });
    }
    expect(await stored()).toEqual(before);
  });

  it('a board it may not add to gains nothing', async () => {
    await save({ access: { ...allowAll, default: 'read' } });
    await inRun();
    const before = await stored();
    expect((await tool('canvas.objects.add', { kind: 'sticky', title: 'New' })).body).toMatchObject({ ok: false, code: 'access_denied' });
    expect((await tool('canvas.room.create', { seats: 10 })).body).toMatchObject({ ok: false, code: 'access_denied' });
    expect(await stored()).toEqual(before);
  });

  it('can still change what it was given', async () => {
    await save({ access: { ...allowAll, default: 'read', objects: { [OTHER]: 'edit' } } });
    await inRun();
    expect((await tool('canvas.objects.update', { objectId: OTHER, fields: { status: 'Done' } })).body).toMatchObject({ ok: true, written: true });
    expect(await statusOf(OTHER)).toBe('Done');
  });

  it('fails closed when the stored access is damaged', async () => {
    await save();
    await inRun();
    await db.update(agentAssignments).set({ access: { default: 'edit' } }).where(eq(agentAssignments.tenantId, tenantId));
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } })).body).toMatchObject({ ok: false, code: 'access_denied' });
    expect((await tool('canvas.board.read', {})).body).toMatchObject({ ok: false, code: 'access_denied' });
    expect((await send('victor', 'GET', `/sessions/${SESSION}/agents`)).body.agents).toMatchObject([{ access: null }]);
  });
});

describe('a change that asks first', () => {
  // Built per call: the board's ids are made before each test, after this block is read.
  const change = () => ['canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } }] as const;
  beforeEach(async () => {
    await save({ access: { ...allowAll, objects: { [CARD]: 'ask' } } });
    await inRun();
  });
  const waiting = (as: string, role = 'viewer') =>
    listSessionApprovals(db, env, tenantId, { userId: who(as), role, isManager: role === 'manager' }, SESSION);

  it('raises one approval however often the agent retries, and the session\'s inbox lists it', async () => {
    const first = (await tool(...change())).body;
    expect(first).toMatchObject({ ok: false, code: 'awaiting_approval', approvalId: expect.any(String) });
    expect((await tool(...change())).body.approvalId).toBe(first.approvalId);
    expect(await statusOf(CARD)).toBeUndefined();
    expect(await waiting('victor')).toMatchObject([{ id: first.approvalId, source: 'canvas', agentRef: SEAT, canvasEdit: { tool: change()[0],objectIds: [CARD] } }]);
    expect(await waiting('nobody')).toBeNull();
  });

  /** A cloud run on a ticket of a project the session is linked to. */
  async function linkedExecution(): Promise<number> {
    const [project] = await db.insert(projects).values({ tenantId, key: `INBOX-${n}`, name: 'Inbox' }).returning({ id: projects.id });
    const [task] = await db.insert(tasks).values({ tenantId, projectId: project!.id, key: `INBOX-${n}-1`, title: 'Ship it' }).returning({ id: tasks.id });
    const [execution] = await db.insert(executions).values({ tenantId, taskId: task!.id, submittedBy: 'system:test' }).returning({ id: executions.id });
    await db.insert(creationSessionProjectLinks).values({ sessionId: SESSION, projectId: project!.id });
    return execution!.id;
  }

  it('regression: a question behind more newer gates than one read holds is listed for the developer who may answer it', async () => {
    const executionId = await linkedExecution();
    const question = crypto.randomUUID();
    const gate = { tenantId, executionId, kind: 'approval', actionType: 'governance.tool_call', description: 'Deploy', createdAt: new Date('2026-12-31T10:00:00.000Z') };
    await db.insert(approvals).values(Array.from({ length: LIST_ROW_CAP + 1 }, () => ({ ...gate, id: crypto.randomUUID() })));
    await db.insert(approvals).values({ ...gate, id: question, kind: 'question', actionType: 'ask_human', createdAt: new Date('2026-12-31T09:00:00.000Z') });
    expect(await waiting('eddie', 'developer')).toMatchObject([{ id: question }]);
    expect(await waiting('eddie', 'viewer')).toEqual([]);
    const shown = (await waiting('olive', 'manager'))!.map(({ id }) => id);
    expect(new Set(shown).size).toBe(LIST_ROW_CAP);
  });

  it('regression: no cloud run\'s request is read for a viewer who may decide none of them', async () => {
    await db.insert(approvals).values({ id: crypto.randomUUID(), tenantId, executionId: await linkedExecution(), kind: 'question', actionType: 'ask_human', description: 'Which one?' });
    const select = vi.spyOn(db, 'select');
    const rowReads = () => select.mock.calls.filter(([fields]) => fields && 'approval' in fields).length;
    try {
      expect(await waiting('eddie', 'viewer')).toEqual([]);
      expect(rowReads()).toBe(0);
      expect(await waiting('eddie', 'developer')).toHaveLength(1);
      expect(rowReads()).toBe(1);
    } finally {
      select.mockRestore();
    }
  });

  it('regression: more newer requests than one read holds, expired or another person\'s own, do not hide an open one', async () => {
    const executionId = await linkedExecution();
    const question = crypto.randomUUID();
    const row = { tenantId, executionId, kind: 'question', actionType: 'ask_human', description: 'Which one?', createdAt: new Date('2026-12-31T10:00:00.000Z') };
    const many = (over: Partial<typeof approvals.$inferInsert>) => Array.from({ length: LIST_ROW_CAP }, () => ({ ...row, ...over, id: crypto.randomUUID() }));
    await db.insert(approvals).values(many({ expiresAt: new Date('2020-01-01T00:00:00.000Z') }));
    await db.insert(approvals).values(many({ actionType: 'synapse.step', requestedBy: who('olive') }));
    await db.insert(approvals).values({ ...row, id: question, createdAt: new Date('2026-12-31T09:00:00.000Z') });
    expect(await waiting('eddie', 'developer')).toMatchObject([{ id: question }]);
  });

  it('regression: a cloud run\'s request is listed only for somebody whose decision is accepted, a board editor or not', async () => {
    const executionId = await linkedExecution();
    const [gate, question] = [crypto.randomUUID(), crypto.randomUUID()];
    await db.insert(approvals).values([
      { id: gate, tenantId, executionId, kind: 'approval', actionType: 'governance.tool_call', description: 'Deploy' },
      { id: question, tenantId, executionId, kind: 'question', actionType: 'ask_human', description: 'Which one?' },
    ]);
    const listed = async (as: string, role: string) => (await waiting(as, role))!.map(({ id }) => id).sort();
    expect(await listed('eddie', 'viewer')).toEqual([]);
    expect(await listed('eddie', 'developer')).toEqual([question]);
    expect(await listed('olive', 'manager')).toEqual([gate, question].sort());
  });

  it('regression: everyone on the board reads how many changes of each run wait, a number only, and the run is not judged until they are answered', async () => {
    await tool(...change());
    await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Late' } });
    const counted = async (as: string) => (await send(as, 'GET', `/sessions/${SESSION}/agent-runs`)).body.runs.map((run: { waiting: number }) => run.waiting);
    expect(await counted('victor')).toEqual([2]);
    const { runs: [listed] } = (await send('victor', 'GET', `/sessions/${SESSION}/agent-runs`)).body;
    expect(JSON.stringify(listed)).not.toContain('Late');
    expect((await send('victor', 'GET', `/sessions/${SESSION}/agent-runs/${listed.id}`)).body.run.waiting).toBe(2);

    await send('eddie', 'POST', `/sessions/${SESSION}/agent-runs/${listed.id}/finish`, { outcome: 'succeeded', models: [] });
    const review = () => send('eddie', 'POST', `/sessions/${SESSION}/agent-runs/${listed.id}/review`);
    expect(await review()).toMatchObject({ status: 409, body: { code: 'changes_waiting' } });

    // An answered request, one past its deadline, another session's and another workspace's do not count.
    const [answered, expired] = await db.select().from(approvals).where(eq(approvals.tenantId, tenantId));
    await db.update(approvals).set({ status: 'rejected' }).where(eq(approvals.id, answered!.id));
    expect(await counted('victor')).toEqual([1]);
    await db.update(approvals).set({ expiresAt: new Date('2020-01-01T00:00:00.000Z') }).where(eq(approvals.id, expired!.id));
    const elsewhere = JSON.stringify({ ...JSON.parse(expired!.metadata!), sessionId: crypto.randomUUID() });
    await db.insert(approvals).values({ ...expired!, id: crypto.randomUUID(), metadata: elsewhere });
    expect(await counted('victor')).toEqual([0]);
    const now = new Date();
    await db.insert(approvals).values({ ...expired!, id: crypto.randomUUID() });
    expect(await canvasEditsWaitingByRun(db, tenantId, SESSION.toUpperCase(), now)).toEqual(new Map([[listed.id, 1]]));
    expect(await canvasEditsWaitingByRun(db, tenantId + 100_000, SESSION, now)).toEqual(new Map());
  });

  it('is applied for an approver who edits the board, and for nobody else', async () => {
    await tool(...change());
    const [row] = await db.select().from(approvals).where(eq(approvals.tenantId, tenantId));
    const request = readCanvasEditRequest(row!)!;
    expect(await applyApprovedCanvasEdit(db, env, { tenantId, approverId: who('victor'), request })).toMatchObject({ ok: false });
    expect(await statusOf(CARD)).toBeUndefined();
    expect(await applyApprovedCanvasEdit(db, env, { tenantId, approverId: who('olive'), request })).toEqual({ ok: true });
    expect(await statusOf(CARD)).toBe('Done');
  });
});

describe('a scheduled run', () => {
  /** The token of a real scheduled session of the board's owner, as the schedule issues it. */
  async function scheduledJti(): Promise<string> {
    await db.insert(tenantMembers).values({ tenantId, userId: who('olive'), role: 'owner' });
    const issued = await issueScheduledRunSession(db, { JWT_SECRET: 'test-secret-of-the-scheduled-run' } as never, {
      tenantId, userId: who('olive'), runId: `run-${n}`, sessionId: SESSION, ttlSeconds: 600,
    });
    return decodeJwtPayload<{ jti: string }>(issued.tenantToken).jti;
  }
  const start = (jti?: string) => send('olive', 'POST', `/sessions/${SESSION}/agent-runs`, { agentRef: SEAT, runtime: { id: 'rt-1' } }, jti);

  it('regression: starts an agent only when its last author may run it', async () => {
    await save();
    const jti = await scheduledJti();
    expect(await start(jti)).toMatchObject({ status: 409, body: { code: 'author_may_not_run', error: expect.stringMatching(/save it again/) } });
    expect(await db.select().from(runs).where(eq(runs.tenantId, tenantId))).toEqual([]);
    await makeRunner();
    expect((await start(jti)).status).toBe(201);
  });

  it('starts an agent its owner saved last', async () => {
    await save();
    await save({}, 'olive');
    expect((await start(await scheduledJti())).status).toBe(201);
  });

  it('a person who presses Run decides for themselves, whoever saved the agent', async () => {
    await save();
    await scheduledJti();
    expect((await start(crypto.randomUUID())).status).toBe(201);
  });
});

describe('a run', () => {
  const path = (rest = '') => `/sessions/${SESSION}/agent-runs${rest}`;
  const start = (runtime: unknown = { id: 'rt-1' }) => send('eddie', 'POST', path(), { agentRef: SEAT, runtime });
  beforeEach(async () => {
    await makeRunner();
    await save({ acceptance: [{ id: 'a', text: 'Adds up' }] });
  });

  it('is one at a time per agent, by the database', async () => {
    expect((await send('eddie', 'POST', path(), { agentRef: SEAT })).body).toMatchObject({ code: 'runtime_unavailable' });
    const first = await start();
    expect(first).toMatchObject({ status: 201, body: { run: { status: 'running' }, brief: { canvasTool: { agent: { id: SEAT } } } } });
    expect(await start()).toMatchObject({ status: 409, body: { code: 'already_running' } });
    expect((await send('victor', 'GET', path())).body.runs).toHaveLength(1);
    expect((await send('victor', 'POST', path(), { agentRef: SEAT, runtime: { id: 'x' } })).status).toBe(404);
  });

  it('stores an event once, records the canvas calls it makes, and stops serving them once cancelled', async () => {
    const { brief } = (await start()).body;
    const events = [{ eventId: 'e1', type: 'evidence', title: 'Total read' }];
    await send('eddie', 'POST', path(`/${brief.runId}/events`), { events });
    expect(await send('eddie', 'POST', path(`/${brief.runId}/events`), { events })).toMatchObject({ status: 200, body: { status: 'running', accepted: true, controls: [] } });
    expect(await send('olive', 'POST', path(`/${brief.runId}/events`), { events })).toMatchObject({ status: 403, body: { code: 'not_yours' } });

    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } }, brief.canvasTool.agent)).body).toMatchObject({ ok: true });
    const { run } = (await send('victor', 'GET', path(`/${brief.runId}`))).body;
    expect(run.steps).toMatchObject([{ type: 'evidence', source: 'host' }, { type: 'canvas', source: 'server', objectIds: [CARD], evidence: true }]);

    expect((await send('olive', 'POST', path(`/${brief.runId}/control`), { action: 'cancel' })).body).toMatchObject({ run: { status: 'cancelled' } });
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Late' } }, brief.canvasTool.agent)).body).toMatchObject({ ok: false, code: 'run_not_active' });
    expect(await statusOf(CARD)).toBe('Done');
    expect((await start()).status).toBe(201);
  });

  it('a stored pass with no evidence behind it is read as not checked', async () => {
    const { brief } = (await start()).body;
    await db.update(runs).set({ status: 'succeeded' }).where(eq(runs.kind, 'session_agent_check'));
    expect((await send('victor', 'GET', path(`/${brief.runId}`))).body.run.checks).toMatchObject([{ criterionId: 'a', verdict: 'not_checked' }]);
  });

  it('a host cannot report a step only the server may write', async () => {
    const { brief } = (await start()).body;
    for (const type of ['canvas', 'object']) {
      expect((await send('eddie', 'POST', path(`/${brief.runId}/events`), { events: [{ eventId: 'x', type, title: 'I changed it' }] })).status).toBe(400);
    }
  });
});

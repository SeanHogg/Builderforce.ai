/** What an assigned agent may see and who it is, end to end on real Postgres (PGlite): the newer cases beside `sessionAgents.pglite.test.ts`. */
import { and, eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', async () => (await import('./sessionAgents.mocks.test-util')).authMiddlewareMock);
vi.mock('../../application/storage/tenantStorageCap', async (original) => ({ ...(await original<Record<string, unknown>>()), ...(await import('./sessionAgents.mocks.test-util')).storageCapMock }));
vi.mock('../../application/schedule/armObjectSchedules', async () => (await import('./sessionAgents.mocks.test-util')).armSchedulesMock);
vi.mock('../../application/approval/approvalNotifier', async () => (await import('./sessionAgents.mocks.test-util')).approvalNotifierMock);
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

import { RUN_SILENT_AFTER_MS } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { invalidateTeamCaches } from '../../application/kernel/TeamRoster';
import { agentAssignments, ideAgents, runs } from '../../infrastructure/database/schema';
import { CARD, OTHER, SEAT, SESSION, allowAll, attempts, db, env, inRun, save, send, stored, tenantId, tool } from './sessionAgents.test-util';

const agents = async () => (await send('victor', 'GET', `/sessions/${SESSION}/agents`)).body.agents;

/** The workspace's own CFO: made, switched off, deleted. Each clears the team caches, as every route that does it has to. */
const rowRef = () => `cfo-t${tenantId}`;
const clear = () => invalidateTeamCaches(env, tenantId);
async function fill() { await db.insert(ideAgents).values({ id: rowRef(), tenantId, name: 'Fin', builtinKind: 'cfo' }); await clear(); }
async function switchOff() { await db.update(ideAgents).set({ status: 'inactive' }).where(eq(ideAgents.id, rowRef())); await clear(); }
async function remove() { await db.delete(ideAgents).where(eq(ideAgents.id, rowRef())); await clear(); }

describe('an agent that may not see an object', () => {
  it('regression: an object saved as "cannot see" is kept so, is in no read, and cannot be changed', async () => {
    const access = { ...allowAll, objects: { [CARD]: 'none' } };
    expect(await save({ access })).toMatchObject({ status: 200, body: { agent: { access } } });
    await inRun();
    const before = await stored();
    expect(JSON.stringify((await tool('canvas.board.read', {})).body)).not.toContain(CARD);
    for (const [name, args] of attempts()) {
      const { body } = await tool(name, args);
      // Arranging the board it sees moves nothing: one object is left there, and the tool needs two.
      if (name === 'canvas.objects.arrange') continue;
      // Removing what it may edit would take a connection it may not change; every other call names what is not there for it.
      const connected = JSON.stringify(args) === JSON.stringify({ objectId: OTHER });
      expect({ name, ...body }).toMatchObject(connected ? { ok: false, code: 'access_denied' } : { written: false, result: { ok: false, code: 'not_found' } });
    }
    expect(await stored()).toEqual(before);
  });

  it('regression: an add is decided on the board the agent can see', async () => {
    await save({ access: { ...allowAll, objects: { [CARD]: 'none' } } });
    await inRun();
    const before = await stored();
    expect((await tool('canvas.objects.add', { kind: 'sticky', title: 'Card 0' })).body).toMatchObject({ ok: true, written: true });
    const after = await stored();
    expect(after.objects).toHaveLength(3);
    expect(after.objects).toEqual(expect.arrayContaining(before.objects.map(({ id, content, canvasData }) => expect.objectContaining({ id, content, canvasData }))));
    expect(after.connections).toHaveLength(1);
  });
});

describe('a seat and the agent that fills it', () => {
  const rows = () => db.select().from(agentAssignments).where(eq(agentAssignments.tenantId, tenantId));

  it('regression: limits saved for the seat hold for the agent that fills it later, which is listed once', async () => {
    const access = { ...allowAll, objects: { [CARD]: 'read' } };
    await save({ access });
    await fill();
    expect(await agents()).toMatchObject([{ agentRef: `cfo-t${tenantId}`, agentKind: 'workforce', instructions: 'Fix the budget', access }]);
    await inRun();
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } })).body).toMatchObject({ ok: false, code: 'access_denied' });
    expect((await tool('canvas.board.read', {}, { id: `cfo-t${tenantId}` })).body).toMatchObject({ ok: false, code: 'run_not_active' });
  });

  it('regression: saving it under either ref writes one assignment, and removing it leaves none', async () => {
    await save();
    await fill();
    expect((await save({ agentKind: 'workforce', agentRef: `cfo-t${tenantId}`, instructions: 'Close the books' })).status).toBe(200);
    expect(await rows()).toHaveLength(1);
    expect(await agents()).toMatchObject([{ instructions: 'Close the books' }]);
    expect((await send('eddie', 'DELETE', `/sessions/${SESSION}/agents?agentRef=cfo-t${tenantId}`)).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it.each([['switched off', switchOff], ['deleted', remove]])('regression: after its row is %s it is still one agent, under its seat, with the access it had', async (_what, end) => {
    await fill();
    await save({ agentKind: 'workforce', agentRef: rowRef(), access: { ...allowAll, default: 'read' } });
    await end();
    expect(await agents()).toMatchObject([{ agentRef: SEAT, agentKind: 'builtin', access: { default: 'read' } }]);
    expect(await save({ onlyIfNew: true })).toMatchObject({ status: 409, body: { code: 'already_assigned' } });
    expect((await save({ access: undefined, instructions: 'Close the books' })).body.agent).toMatchObject({ agentRef: SEAT, access: { default: 'read' } });
    expect(await rows()).toHaveLength(1);
  });

  it('regression: two saved assignments of one agent give it the stricter access, whichever was saved last', async () => {
    await save({ access: { ...allowAll, default: 'read' } });
    const [{ id: _id, agentHandle: _handle, ...first }] = await rows() as [typeof agentAssignments.$inferSelect];
    const loose = { ...allowAll, acceptance: [] };
    await db.insert(agentAssignments).values({ ...first, agentKind: 'workforce', agentRef: rowRef(), access: loose, updatedAt: new Date(first.updatedAt.getTime() + 1_000) });
    expect(await agents()).toMatchObject([{ agentRef: SEAT, access: { default: 'read' } }]);
    await inRun();
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } })).body).toMatchObject({ ok: false, code: 'access_denied' });
    // Saving it again says what it may do, and leaves one.
    await save();
    expect(await agents()).toMatchObject([{ access: { default: 'edit' } }]);
    expect(await rows()).toHaveLength(1);
  });

  const path = () => `/sessions/${SESSION}/agent-runs`;
  const startAs = (agentRef: string) => send('eddie', 'POST', path(), { agentRef, runtime: { id: 'rt-1' } });
  const listed = async () => (await send('eddie', 'GET', path())).body.runs;

  it('regression: a run started as the seat is the agent\'s run once the seat is filled: listed, served, and the only one', async () => {
    await save();
    await inRun();
    await fill();
    expect(await listed()).toMatchObject([{ agentRef: rowRef(), status: 'running' }]);
    expect((await tool('canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } })).body).toMatchObject({ ok: true, written: true });
    for (const ref of [SEAT, rowRef()]) expect(await startAs(ref)).toMatchObject({ status: 409, body: { code: 'already_running' } });
  });

  it.each([['switched off', switchOff], ['deleted', remove]])('regression: a run started as the row is the agent\'s run after the row is %s', async (_what, end) => {
    await fill();
    await save();
    await inRun();
    await end();
    expect(await listed()).toMatchObject([{ agentRef: SEAT, status: 'running' }]);
    expect((await tool('canvas.board.read', {})).body).toMatchObject({ ok: true });
    for (const ref of [SEAT, rowRef()]) expect(await startAs(ref)).toMatchObject({ status: 409, body: { code: 'already_running' } });
  });

  it('regression: a run stored under the seat holds the place of the filled one, and is closed once it is silent', async () => {
    await save();
    await inRun();
    const [run] = await db.select().from(runs).where(and(eq(runs.tenantId, tenantId), eq(runs.kind, 'session_agent')));
    const before = (over: object) => db.update(runs).set({ input: { ...(run!.input as object), agentRef: SEAT }, ...over }).where(eq(runs.id, run!.id));
    await before({});
    await fill();
    expect(await startAs(rowRef())).toMatchObject({ status: 409, body: { code: 'already_running' } });
    await before({ updatedAt: new Date(Date.now() - RUN_SILENT_AFTER_MS - 1_000) });
    expect((await startAs(rowRef())).status).toBe(201);
    expect((await listed()).map(({ agentRef, status }: { agentRef: string; status: string }) => [agentRef, status])).toEqual([[rowRef(), 'running'], [rowRef(), 'failed']]);
  });
});

describe('a save for a new agent only', () => {
  it('regression: answers 409 for an agent that is in the session, and keeps what it has', async () => {
    expect((await save({ onlyIfNew: true })).status).toBe(200);
    const first = await agents();
    expect(await save({ onlyIfNew: true, instructions: 'Something else', access: { ...allowAll, default: 'read' } }, 'olive')).toMatchObject({ status: 409, body: { code: 'already_assigned' } });
    await fill();
    expect(await save({ onlyIfNew: true, agentRef: SEAT, instructions: 'Something else' })).toMatchObject({ status: 409, body: { code: 'already_assigned' } });
    expect(await agents()).toMatchObject([{ instructions: first[0].instructions, access: first[0].access, savedBy: first[0].savedBy }]);
  });
});

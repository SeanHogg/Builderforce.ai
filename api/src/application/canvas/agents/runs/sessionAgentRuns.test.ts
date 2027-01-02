import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import type { AgentAssignment } from '../../../agent/agentAssignmentModel';
import type { BuiltinAgentRow } from '../../../agent/builtinAgentRef';
import { agentRefsFrom } from '../seatedAgents';
import type { SessionAgentAccess } from '../sessionAgentAccess';
import { memoryRunStore, type MemoryRunStore } from './__fixtures__/memoryRunStore';
import type { AskReviewer } from './reviewSessionAgentRun';
import { HOST_STEPS_MAX, RUN_SILENT_AFTER_MS, RUN_STEPS_MAX, boundedStep } from './sessionAgentRunModel';
import { SessionAgentRuns, type ReportedEvent, type SessionRef } from './sessionAgentRuns';

const CARD = 'aaaaaaaa-0000-4000-8000-000000000001';
const ref: SessionRef = { tenantId: 7, sessionId: 's1', objectId: 'obj-1' };
const access: SessionAgentAccess = { objects: {}, default: 'edit', askFirst: [], acceptance: [{ id: 'a', text: 'The budget adds up' }] };
const assignment = (over: Partial<AgentAssignment> = {}): AgentAssignment => ({
  id: 'as-1', agentHandle: 1, agentKind: 'workforce', agentRef: 'agent-1', scope: 'canvas', scopeId: 's1', projectId: null, executionScope: 'project',
  role: 'default', name: 'Ada', governance: null, session: { taskTemplate: 'Fix the budget', model: 'm-1', access }, addedBy: 'u1',
  createdAt: '', updatedAt: '', ...over,
});

let store: MemoryRunStore;
let now: Date;
let assigned: AgentAssignment | null;
let org: WorkforceOrg | null;
let reviewer: AskReviewer;
let runs: SessionAgentRuns;
/** The changes that wait for an answer, by run id. */
let unanswered: Map<number, number>;
let countReads: number;
/** The workspace's own built-in agents. */
let builtins: BuiltinAgentRow[];

beforeEach(() => {
  builtins = [];
  unanswered = new Map();
  countReads = 0;
  store = memoryRunStore();
  now = new Date('2026-12-31T12:00:00.000Z');
  assigned = assignment();
  org = null;
  reviewer = async () => null;
  runs = new SessionAgentRuns({
    store, assignment: async () => assigned, org: async () => org, projectId: async () => 3, reviewer: () => reviewer, now: () => now,
    changesWaiting: async () => { countReads += 1; return unanswered; }, agentRefs: async () => agentRefsFrom(7, builtins),
  });
});

const start = (over: Partial<{ userId: string; runtimeId: string | undefined }> = {}) =>
  runs.start(ref, { agentRef: 'agent-1', userId: 'u1', runtimeId: 'rt-1', ...over });
async function started(): Promise<number> {
  const out = await start();
  if (!out.ok) throw new Error(out.error);
  return out.run.id;
}
const event = (eventId: string, over: Partial<ReportedEvent> = {}): ReportedEvent => ({ eventId, type: 'evidence', title: 'Read the total', ...over });
const later = (ms: number) => { now = new Date(now.getTime() + ms); };

describe('starting a run', () => {
  it('records the run with its criteria and answers the brief', async () => {
    const out = await start();
    expect(out).toMatchObject({
      ok: true,
      run: { status: 'running', startedBy: 'u1', checks: [{ criterionId: 'a', verdict: 'not_checked' }] },
      brief: { projectId: 3, model: 'm-1', canvasTool: { agent: { id: 'agent-1', runId: 1 } } },
    });
  });

  it('never claims to have started a runtime that is not there', async () => {
    expect(await start({ runtimeId: undefined })).toMatchObject({ ok: false, code: 'runtime_unavailable' });
    expect(store.rows).toHaveLength(0);
  });

  it('refuses an agent that is not assigned, whose access is unreadable, or that was asked to do nothing', async () => {
    assigned = null;
    expect(await start()).toMatchObject({ ok: false, code: 'not_assigned' });
    assigned = assignment({ session: { taskTemplate: 'x', model: null, access: { default: 'edit' } } });
    expect(await start()).toMatchObject({ ok: false, code: 'access_unreadable' });
    assigned = assignment({ session: { taskTemplate: '  ', model: null, access } });
    expect(await start()).toMatchObject({ ok: false, code: 'no_instructions' });
    assigned = assignment({ agentRef: 'manifest:writer', agentKind: 'manifest' });
    expect(await start()).toMatchObject({ ok: false, code: 'agent_not_declared' });
  });

  it('runs one at a time per agent, and a run that went silent does not hold its place', async () => {
    const first = await started();
    expect(await start()).toMatchObject({ ok: false, code: 'already_running' });
    later(RUN_SILENT_AFTER_MS + 1);
    expect(await start()).toMatchObject({ ok: true });
    expect(await runs.detail(ref, first)).toMatchObject({ ok: true, run: { status: 'failed' } });
  });

  const seat = { agentKind: 'builtin', agentRef: 'seat:finance' };
  const filled = { agentKind: 'workforce', agentRef: 'cfo-t7' };
  const cfo = (active: boolean): BuiltinAgentRow[] => [{ id: 'cfo-t7', kind: 'cfo', active }];

  it.each([
    ['its seat is filled', seat, filled, [], cfo(true), 'cfo-t7'],
    ['its row is switched off', filled, seat, cfo(true), cfo(false), 'seat:finance'],
    ['its row is deleted', filled, seat, cfo(true), [], 'seat:finance'],
  ])('regression: a run stays the agent\'s own after %s: listed under the same ref, one at a time, and closed when silent', async (_what, before, after, was, is, shown) => {
    [assigned, builtins] = [assignment(before), was];
    const first = await started();
    [assigned, builtins] = [assignment(after), is];
    expect(await runs.list(ref)).toMatchObject([{ id: first, agentRef: shown, status: 'running' }]);
    expect(await runs.detail(ref, first)).toMatchObject({ run: { agentRef: shown } });
    expect(await start()).toMatchObject({ ok: false, code: 'already_running' });
    later(RUN_SILENT_AFTER_MS + 1);
    expect(await start()).toMatchObject({ ok: true, run: { agentRef: shown }, brief: { canvasTool: { agent: { id: shown } } } });
    expect(await runs.detail(ref, first)).toMatchObject({ run: { status: 'failed' } });
  });

  it('regression: a run stored under the seat before runs had one spelling holds its agent\'s place too', async () => {
    [assigned, builtins] = [assignment(filled), cfo(true)];
    const first = await started();
    (store.rows[0]!.input as { agentRef: string }).agentRef = 'seat:finance';
    expect(await runs.list(ref)).toMatchObject([{ id: first, agentRef: 'cfo-t7' }]);
    expect(await start()).toMatchObject({ ok: false, code: 'already_running' });
    later(RUN_SILENT_AFTER_MS + 1);
    expect(await start()).toMatchObject({ ok: true });
  });

  it('an agent whose row has an older id is briefed by the ref its calls are matched by', async () => {
    [assigned, builtins] = [assignment({ agentRef: 'old-manager' }), [{ id: 'old-manager', kind: 'manager', active: true }]];
    expect(await start()).toMatchObject({ ok: true, run: { agentRef: 'old-manager' }, brief: { canvasTool: { agent: { id: 'manager-t7' } } } });
  });
});

describe('what the runtime reports', () => {
  it('stores each event once, however often it is sent', async () => {
    const id = await started();
    await runs.report(ref, id, 'u1', [event('e1')], []);
    expect(await runs.report(ref, id, 'u1', [event('e1'), event('e2')], [])).toMatchObject({ ok: true, status: 'running', accepted: true });
    expect(await runs.detail(ref, id)).toMatchObject({ ok: true, run: { steps: [{ source: 'host' }, { source: 'host' }] } });
  });

  it('only the person whose browser runs it may report or finish', async () => {
    const id = await started();
    expect(await runs.report(ref, id, 'u2', [event('e1')], [])).toMatchObject({ ok: false, code: 'not_yours' });
    expect(await runs.finish(ref, id, 'u2', { outcome: 'succeeded', models: [] })).toMatchObject({ ok: false, code: 'not_yours' });
  });

  it('a run of another session is not found', async () => {
    const id = await started();
    const other = { ...ref, sessionId: 's2' };
    expect(await runs.detail(other, id)).toMatchObject({ ok: false, code: 'not_found' });
    expect(await runs.cancel(other, id)).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('an empty report is a heartbeat', async () => {
    const id = await started();
    later(RUN_SILENT_AFTER_MS - 1);
    await runs.report(ref, id, 'u1', [], []);
    later(RUN_SILENT_AFTER_MS - 1);
    expect(await runs.detail(ref, id)).toMatchObject({ ok: true, run: { status: 'running' } });
    later(2);
    expect(await runs.detail(ref, id)).toMatchObject({ ok: true, run: { status: 'unresponsive' } });
  });

  it('says so when a run holds as many steps as it keeps', async () => {
    const id = await started();
    await store.addSteps(7, id, Array.from({ length: HOST_STEPS_MAX }, (_, n) => ({ input: boundedStep({ eventId: `x${n}`, type: 'note', title: 'x' }), ok: true })), now);
    expect(await runs.report(ref, id, 'u1', [event('over')], [])).toMatchObject({ ok: true, accepted: false });
  });

  it('regression: the canvas calls the server wrote do not use up what the host may report', async () => {
    const id = await started();
    await store.addSteps(7, id, Array.from({ length: HOST_STEPS_MAX }, (_, n) => ({ input: boundedStep({ eventId: `c${n}`, type: 'canvas', title: 'x', wrote: true }), ok: true })), now);
    expect(await runs.report(ref, id, 'u1', [event('e1')], [])).toMatchObject({ ok: true, accepted: true });
  });

  it('regression: a list and a heartbeat never load every row of the runs', async () => {
    const id = await started();
    store.children = async () => { throw new Error('read every row'); };
    expect(await runs.report(ref, id, 'u1', [event('e1')], [])).toMatchObject({ ok: true, controls: [] });
    expect(await runs.list(ref)).toMatchObject([{ id, status: 'running', checks: [{ criterionId: 'a', verdict: 'not_checked' }] }]);
  });
});

describe('stopping and steering', () => {
  it('a message is repeated until the runtime says it delivered it', async () => {
    const id = await started();
    const sent = await runs.steer(ref, id, 'u2', 'Use euros');
    if (!sent.ok) throw new Error(sent.error);
    const controls = async (delivered: number[]) => {
      const out = await runs.report(ref, id, 'u1', [], delivered);
      return out.ok ? out.controls : null;
    };
    expect(await controls([])).toEqual([{ id: sent.control.id, message: 'Use euros' }]);
    expect(await controls([])).toHaveLength(1);
    expect(await controls([sent.control.id])).toEqual([]);
  });

  it('regression: cancelling a run withdraws the messages that wait for it, and no others', async () => {
    const id = await started();
    const heard = await runs.steer(ref, id, 'u2', 'Use euros');
    await runs.report(ref, id, 'u1', [], [heard.ok ? heard.control.id : 0]);
    await runs.steer(ref, id, 'u2', 'And round them');
    await runs.cancel(ref, id);
    expect(await store.queuedControls(ref.tenantId, id)).toEqual([]);
    expect(store.rows.filter(({ kind }) => kind === 'session_agent_control').map(({ status }) => status)).toEqual(['succeeded', 'cancelled']);
  });

  it('a cancelled run is told to stop, stores nothing more and cannot be finished', async () => {
    const id = await started();
    expect(await runs.cancel(ref, id)).toMatchObject({ ok: true, run: { status: 'cancelled' } });
    expect(await runs.report(ref, id, 'u1', [event('late')], [])).toEqual({ ok: true, status: 'cancelled', accepted: false, controls: [] });
    expect(await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['m-1'] })).toMatchObject({ ok: false, code: 'not_running' });
    expect(await runs.steer(ref, id, 'u1', 'hello')).toMatchObject({ ok: false, code: 'not_running' });
  });
});

describe('the verdict', () => {
  const passes = (model: string, evidence: number[]): AskReviewer => async () => ({ value: { checks: [{ criterionId: 'a', verdict: 'passed', evidence }] }, model });
  async function finished(): Promise<{ id: number; evidence: number }> {
    const id = await started();
    await runs.report(ref, id, 'u1', [event('e1')], []);
    await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['worker', 'worker'] });
    return { id, evidence: store.rows.find((row) => row.kind === 'session_agent_step')!.id };
  }

  it('a run that succeeded has passed nothing until it is reviewed', async () => {
    const { id } = await finished();
    expect(await runs.detail(ref, id)).toMatchObject({ ok: true, run: { status: 'succeeded', models: ['worker'], review: null, checks: [{ verdict: 'not_checked' }] } });
  });

  it('a running run cannot be reviewed', async () => {
    expect(await runs.review(ref, await started(), 'u1')).toMatchObject({ ok: false, code: 'still_running' });
  });

  it('a different model\'s pass on stored evidence is stored, with who gave it', async () => {
    const { id, evidence } = await finished();
    reviewer = passes('reviewer', [evidence]);
    expect(await runs.review(ref, id, 'u1')).toMatchObject({
      ok: true, run: { review: { model: 'reviewer', problem: null }, checks: [{ verdict: 'passed', evidence: [evidence] }] },
    });
  });

  it('a later review replaces the verdicts: the worker\'s own model un-passes them', async () => {
    const { id, evidence } = await finished();
    reviewer = passes('reviewer', [evidence]);
    await runs.review(ref, id, 'u1');
    reviewer = passes('worker', [evidence]);
    expect(await runs.review(ref, id, 'u1')).toMatchObject({ ok: true, run: { review: { problem: 'same_model' }, checks: [{ verdict: 'not_checked' }] } });
  });

  it('reads back the objects the run changed, as they stand now', async () => {
    const id = await started();
    store.board.push({ id: CARD, kind: 'sticky', content: { title: 'Budget 100' } });
    await store.addSteps(7, id, [{ input: boundedStep({ eventId: 'c1', type: 'canvas', title: 'update', objectIds: [CARD], wrote: true }), ok: true }], now);
    await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['worker'] });
    let read = '';
    reviewer = async (_system, user) => { read = user; return null; };
    await runs.review(ref, id, 'u1');
    expect(read).toContain('Budget 100');
    expect(await runs.detail(ref, id)).toMatchObject({ ok: true, run: { steps: [{ type: 'canvas' }, { type: 'object', source: 'server', evidence: true }] } });
  });

  it('regression: a later review reads an object as it stands now, and a pass on an earlier read-back is not checked', async () => {
    const id = await started();
    store.board.push({ id: CARD, kind: 'sticky', content: { title: 'Budget 100' } });
    await store.addSteps(7, id, [{ input: boundedStep({ eventId: 'c1', type: 'canvas', title: 'update', objectIds: [CARD], wrote: true }), ok: true }], now);
    await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['worker'] });
    await runs.review(ref, id, 'u1');
    const readBacks = () => store.rows.filter((row) => (row.input as { type?: string }).type === 'object').map((row) => row.id);
    const old = readBacks()[0]!;

    later(1);
    store.board[0] = { id: CARD, kind: 'sticky', content: { title: 'Budget 7' } };
    let read = '';
    reviewer = async (_system, user) => { read = user; return { value: { checks: [{ criterionId: 'a', verdict: 'passed', evidence: [old] }] }, model: 'reviewer' }; };
    expect(await runs.review(ref, id, 'u1')).toMatchObject({ ok: true, run: { checks: [{ verdict: 'not_checked', evidence: [] }] } });
    expect(read).toContain('Budget 7');
    expect(read).not.toContain('Budget 100');

    // Deleted from the board: there is nothing newer to read, and the old read-back still proves nothing.
    later(1);
    store.board.length = 0;
    reviewer = passes('reviewer', [readBacks().at(-1)!]);
    expect(await runs.review(ref, id, 'u1')).toMatchObject({ ok: true, run: { checks: [{ verdict: 'not_checked' }] } });
  });

  it('regression: a run that holds all the steps it keeps is still judged on its objects as they stand, and reviews do not add up', async () => {
    const id = await started();
    store.board.push({ id: CARD, kind: 'sticky', content: { title: 'Budget 100' } });
    const wrote = { input: boundedStep({ eventId: 'c1', type: 'canvas', title: 'update', objectIds: [CARD], wrote: true }), ok: true };
    const notes = Array.from({ length: RUN_STEPS_MAX - 1 }, (_, n) => ({ input: boundedStep({ eventId: `x${n}`, type: 'note', title: 'x' }), ok: true }));
    await store.addSteps(7, id, [...notes, wrote], now);
    await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['worker'] });
    let read = '';
    reviewer = async (_system, user) => { read = user; return null; };
    await runs.review(ref, id, 'u1');
    expect(read).toContain('Budget 100');
    for (let n = 0; n < 3; n += 1) { later(1); await runs.review(ref, id, 'u1'); }
    expect(await store.countSteps(7, id)).toBe(RUN_STEPS_MAX + 1);
  });

  it('regression: of many changed objects, the ones changed last are read back', async () => {
    const id = await started();
    const cards = Array.from({ length: 25 }, (_, n) => `card-${n}`);
    store.board.push(...cards.map((card) => ({ id: card, kind: 'sticky', content: { title: `Title of ${card}.` } })));
    // The first card is changed again at the end.
    const changed = [...cards, cards[0]!].map((card, n) => ({ input: boundedStep({ eventId: `c${n}`, type: 'canvas', title: 'update', objectIds: [card], wrote: true }), ok: true }));
    await store.addSteps(7, id, changed, now);
    await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['worker'] });
    let read = '';
    reviewer = async (_system, user) => { read = user; return null; };
    await runs.review(ref, id, 'u1');
    expect(read).toContain('Title of card-0.');
    expect(read).toContain('Title of card-24.');
    expect(read).not.toContain('Title of card-1.');
  });

  it.each(['earlier', 'later'] as const)('regression: of two overlapping reviews the one that read the board later stands, when the %s one answers last', async (last) => {
    const id = await started();
    store.board.push({ id: CARD, kind: 'sticky', content: { title: 'Budget 100' } });
    await store.addSteps(7, id, [{ input: boundedStep({ eventId: 'c1', type: 'canvas', title: 'update', objectIds: [CARD], wrote: true }), ok: true }], now);
    await runs.finish(ref, id, 'u1', { outcome: 'succeeded', models: ['worker'] });
    /** A review that has read the board and waits for its model, which passes the criterion on that read-back. */
    const begin = async (model: string) => {
      let answer!: () => void;
      const answered = new Promise<void>((resolve) => { answer = resolve; });
      let evidence = 0;
      const asked = new Promise<void>((resolve) => {
        reviewer = async (...request) => {
          evidence = store.rows.at(-1)!.id;
          resolve();
          await answered;
          return passes(model, [evidence])(...request);
        };
      });
      const review = runs.review(ref, id, 'u1');
      await asked;
      return { evidence, end: () => { answer(); return review; } };
    };
    const earlier = await begin('first');
    later(1);
    const newest = await begin('second');
    const order = last === 'earlier' ? [newest, earlier] : [earlier, newest];
    await order[0]!.end();
    expect(await order[1]!.end()).toMatchObject({ ok: true, run: { review: { model: 'second' }, checks: [{ verdict: 'passed', evidence: [newest.evidence] }] } });
  });

  it('regression: a run is not judged while changes of it wait for an answer, and its reviewer is not asked', async () => {
    const { id, evidence } = await finished();
    let asked = 0;
    reviewer = async (...request) => { asked += 1; return passes('reviewer', [evidence])(...request); };
    unanswered.set(id, 2);
    expect(await runs.review(ref, id, 'u1')).toMatchObject({ ok: false, code: 'changes_waiting' });
    expect(asked).toBe(0);
    expect(await runs.detail(ref, id)).toMatchObject({ ok: true, run: { waiting: 2, review: null } });
    unanswered.clear();
    expect(await runs.review(ref, id, 'u1')).toMatchObject({ ok: true, run: { waiting: 0, checks: [{ verdict: 'passed' }] } });
  });

  it('regression: the list says how many changes of each run wait, in one read for all of them', async () => {
    const { id: first } = await finished();
    const { id: second } = await finished();
    unanswered.set(first, 1);
    countReads = 0;
    expect((await runs.list(ref)).map(({ id, waiting }) => [id, waiting])).toEqual([[second, 0], [first, 1]]);
    expect(countReads).toBe(1);
  });

  it('regression: the list gives the same verdicts as the run itself', async () => {
    const { id, evidence } = await finished();
    reviewer = passes('reviewer', [evidence]);
    await runs.review(ref, id, 'u1');
    expect(await runs.list(ref)).toMatchObject([{ id, checks: [{ verdict: 'passed', evidence: [evidence] }] }]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const run = vi.hoisted(() => ({
  createTask: vi.fn(), dispatch: vi.fn(), archiveMany: vi.fn(), repo: null as unknown,
  /** The creation hook the LAST constructed TaskService was given. */
  hook: null as ((info: unknown) => Promise<void>) | null,
  /** Every `taskCreatedHook(db)` built, and what each recorded. */
  recorded: [] as Array<{ db: unknown; info: unknown }>,
  hookFails: false,
  events: [] as string[],
  /** The transaction handle the claim hands `create`. */
  tx: { tx: true } as unknown,
}));
vi.mock('../../task/TaskService', () => ({
  TaskService: class {
    constructor(...deps: unknown[]) { run.hook = deps[7] as typeof run.hook; }
    createTask = run.createTask; archiveMany = run.archiveMany;
  },
}));
vi.mock('../../repos/resolveDefaultRepo', () => ({ resolveDefaultRepoForProject: vi.fn(async () => run.repo) }));
vi.mock('../../task/taskCreationHook', () => ({
  taskCreatedHook: (db: unknown) => async (info: unknown) => {
    run.events.push('hook');
    if (run.hookFails) throw new Error('activity insert failed');
    run.recorded.push({ db, info });
  },
}));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('../../../infrastructure/repositories/TaskRepository', () => ({ TaskRepository: class {} }));
vi.mock('../../../infrastructure/repositories/ProjectRepository', () => ({ ProjectRepository: class {} }));
vi.mock('../../../buildRuntimeService', () => ({ buildRuntimeService: () => ({}) }));
vi.mock('../../runtime/dispatchCloudRun', () => ({
  dispatchCloudRunForTask: run.dispatch,
  dispatchError: (e: unknown) => ({ executionId: null, refusal: { message: String(e) } }),
}));
const lock = vi.hoisted(() => ({ open: null as number | null }));
vi.mock('./conversionRunLock', () => ({
  CONVERSION_WRITE_PATHS: ['.builderforce/conversion/proposed/'],
  claimConversionTask: vi.fn(async (_db: unknown, _t: number, _p: number, create: (tx: unknown) => Promise<number>) => {
    if (lock.open !== null) return { ok: false, open: lock.open };
    const taskId = await create(run.tx);
    run.events.push('commit');
    return { ok: true, taskId };
  }),
}));

import { conversionBrief, launchConversionAgent } from './agentRun';
import { SERVER_TO_HANDLERS_SKILL } from './convertedSteps';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import type { ConversionPlan } from './types';

const plan = (needsAgent: boolean): ConversionPlan => ({
  inventory: { entry: 'server.ts', framework: 'express', routes: [], blockers: [] },
  planHash: 'p',
  routes: [{
    method: 'GET', path: '/api/report', params: [], file: 'server.ts', line: 4, bodyHash: 'abc123', snippet: "app.get('/api/report', …)",
    outcome: needsAgent
      ? { status: 'needsAgent', reason: 'control-flow', handlerName: 'srv-get-report', sample: { method: 'GET', path: '/report', query: {}, body: {} } }
      : { status: 'unsupported', reason: 'websocket' },
  }],
});

describe('conversionBrief', () => {
  it('points the agent at the skill, the proposal path and the route’s hash — never at handlers/', () => {
    const brief = conversionBrief(plan(true))!;
    expect(brief.description).toContain(`\`${SERVER_TO_HANDLERS_SKILL}\``);
    expect(brief.description).toContain('.builderforce/conversion/proposed/srv-get-report.json');
    expect(brief.description).toContain('bodyHash: abc123');
    expect(brief.description).toContain('handler route: /report');
    expect(brief.description).toContain('NOTHING under handlers/');
  });

  it('is null when no route needs the agent', () => {
    expect(conversionBrief(plan(false))).toBeNull();
  });
});

const launch = (needsAgent: boolean) => launchConversionAgent({
  env: {} as never, db: {} as never, tenantId: 3, projectId: 7,
  actor: { type: 'user', ref: 'u1', name: 'Ada' } as never, actorId: 'u1', plan: plan(needsAgent),
});

describe('launchConversionAgent', () => {
  beforeEach(() => {
    lock.open = null;
    run.repo = null;
    run.dispatch.mockReset();
    run.createTask.mockReset();
    run.archiveMany.mockReset();
    run.archiveMany.mockResolvedValue([]);
    run.hook = null;
    run.recorded = [];
    run.hookFails = false;
    run.events = [];
  });

  /** A createTask that fires the creation hook it was constructed with, as the real service does. */
  const createFiringHook = () => run.createTask.mockImplementation(async () => {
    await run.hook!({ taskId: 41, projectId: 7, title: 't', key: null, taskType: 'task', via: 'server_conversion' });
    return { toPlain: () => ({ id: 41 }) };
  });

  it('regression: the creation hook is recorded on the plain handle AFTER the claim commits, never inside its transaction (round 7, L5)', async () => {
    createFiringHook();
    run.dispatch.mockResolvedValue({ executionId: 900 });
    const db = {};
    await launchConversionAgent({
      env: {} as never, db: db as never, tenantId: 3, projectId: 7,
      actor: { type: 'user', ref: 'u1', name: 'Ada' } as never, actorId: 'u1', plan: plan(true),
    });
    expect(run.events).toEqual(['commit', 'hook']);
    expect(run.recorded).toHaveLength(1);
    expect(run.recorded[0]!.db).toBe(db);
    expect(run.recorded[0]!.db).not.toBe(run.tx);
    expect(run.recorded[0]!.info).toMatchObject({ taskId: 41, via: 'server_conversion' });
  });

  it('regression: a failed creation record is reported and the committed ticket still runs (round 7, L5)', async () => {
    createFiringHook();
    run.hookFails = true;
    run.dispatch.mockResolvedValue({ executionId: 900 });
    const outcome = await launch(true);
    expect(outcome).toEqual({ ok: true, taskId: 41, executionId: 900, refusal: null, refusalDetail: null });
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'recordConversionTaskCreated' }));
  });

  it('regression: a project that codes against a linked repository is refused with the repo-backed code', async () => {
    run.repo = { repoId: 5 };
    const outcome = await launch(true);
    expect(outcome).toEqual({ ok: false, status: 409, code: 'repo-backed', reason: expect.any(String) });
    expect(run.createTask).not.toHaveBeenCalled();
    expect(run.dispatch).not.toHaveBeenCalled();
  });

  it('regression: a run already working on the project is refused with the already-running code', async () => {
    lock.open = 77;
    const outcome = await launch(true);
    expect(outcome).toEqual({ ok: false, status: 409, code: 'already-running', reason: expect.stringContaining('task 77') });
    expect(run.dispatch).not.toHaveBeenCalled();
  });

  it('regression: a refused dispatch archives the ticket so nothing picks it up later', async () => {
    run.createTask.mockResolvedValue({ toPlain: () => ({ id: 41 }) });
    run.dispatch.mockResolvedValue({ executionId: null, refusal: { message: 'monthly cloud-run allowance reached' } });
    const outcome = await launch(true);
    // Round 7, L11: the panel gets a code it translates; the dispatcher's prose is only the detail.
    expect(outcome).toEqual({ ok: true, taskId: 41, executionId: null, refusal: 'run-refused', refusalDetail: 'monthly cloud-run allowance reached' });
    expect(run.archiveMany).toHaveBeenCalledWith(3, [41], true);
  });

  it('regression: a dispatch that throws archives the ticket too', async () => {
    run.createTask.mockResolvedValue({ toPlain: () => ({ id: 41 }) });
    run.dispatch.mockRejectedValue(new Error('boom'));
    const outcome = await launch(true);
    expect(outcome).toMatchObject({ ok: true, taskId: 41, executionId: null, refusal: 'run-refused' });
    expect(run.archiveMany).toHaveBeenCalledWith(3, [41], true);
  });

  it('a started run keeps its ticket', async () => {
    run.createTask.mockResolvedValue({ toPlain: () => ({ id: 41 }) });
    run.dispatch.mockResolvedValue({ executionId: 900 });
    await launch(true);
    expect(run.archiveMany).not.toHaveBeenCalled();
  });

  it('creates the ticket and dispatches ONE human-directed run through the shared dispatcher', async () => {
    run.createTask.mockResolvedValue({ toPlain: () => ({ id: 41 }) });
    run.dispatch.mockResolvedValue({ executionId: 900 });
    const outcome = await launch(true);
    expect(outcome).toEqual({ ok: true, taskId: 41, executionId: 900, refusal: null, refusalDetail: null });
    expect(run.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7, createdVia: 'server_conversion' }), 3);
    const params = run.dispatch.mock.calls[0]![4];
    expect(params).toMatchObject({ taskId: 41, tenantId: 3, force: true });
    expect(JSON.parse(params.payload)).toMatchObject({ runAuthority: { kind: 'human', by: 'u1' } });
  });

  it('regression: the write scope is set in the insert that creates the ticket (round 4, M2)', async () => {
    run.createTask.mockResolvedValue({ toPlain: () => ({ id: 41 }) });
    run.dispatch.mockResolvedValue({ executionId: 900 });
    await launch(true);
    expect(run.createTask).toHaveBeenCalledTimes(1);
    expect(run.createTask.mock.calls[0]![0]).toMatchObject({ writePaths: ['.builderforce/conversion/proposed/'] });
  });

  it('regression: the run may write only under the proposals directory', async () => {
    run.createTask.mockResolvedValue({ toPlain: () => ({ id: 41 }) });
    run.dispatch.mockResolvedValue({ executionId: 900 });
    await launch(true);
    const payload = JSON.parse(run.dispatch.mock.calls[0]![4].payload);
    expect(payload.writePaths).toEqual(['.builderforce/conversion/proposed/']);
  });

  it('regression: a second run is refused (409) while the first conversion task is open', async () => {
    lock.open = 41;
    const outcome = await launch(true);
    expect(outcome).toEqual({ ok: false, status: 409, code: 'already-running', reason: expect.stringContaining('task 41') });
    expect(run.createTask).not.toHaveBeenCalled();
    expect(run.dispatch).not.toHaveBeenCalled();
  });

  it('starts nothing when no route needs the agent', async () => {
    const outcome = await launch(false);
    expect(outcome.ok).toBe(false);
    expect(run.dispatch).not.toHaveBeenCalled();
  });
});

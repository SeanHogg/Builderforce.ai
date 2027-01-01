import { beforeEach, describe, expect, it, vi } from 'vitest';

const runTool = vi.hoisted(() => vi.fn());
vi.mock('../../runAgentCanvasTool', () => ({ runAgentCanvasTool: runTool }));

import { memoryRunStore, type MemoryRunStore } from './__fixtures__/memoryRunStore';
import { recordCanvasStep, runCanvasToolInRun } from './canvasToolInRun';
import { RUN_STEPS_MAX, boundedStep, toRunDetail, type RunInput, type SessionRunRow } from './sessionAgentRunModel';

const at = new Date();
const record: RunInput = {
  sessionId: 's1', agentRef: 'manifest:writer', agentKind: 'manifest', agentName: 'Writer', runtimeId: 'rt', projectId: null, instructions: 'x', model: null,
  access: { objects: {}, default: 'edit', askFirst: [], acceptance: [] }, startedBy: 'u1',
};
let store: MemoryRunStore;
let run: SessionRunRow;
const input = (over: Record<string, unknown> = {}) => ({
  tenantId: 7, sessionId: 's1', userId: 'u1', tool: 'canvas.objects.update', args: { objectId: 'o1' }, agent: { id: 'writer', runId: run.id }, ...over,
});
const call = (over: Record<string, unknown> = {}) => runCanvasToolInRun({} as never, {} as never, input(over), store);
const steps = async () => toRunDetail(run, await store.children(7, run.id), new Date(), 0).steps;

beforeEach(async () => {
  store = memoryRunStore();
  run = (await store.start(7, 'obj-1', record, [], at))!;
  runTool.mockReset().mockResolvedValue({ status: 'ok', revision: 5, written: true, result: { ok: true }, changedIds: ['o1'] });
});

describe('a canvas call made inside a run', () => {
  it('is served and recorded by the server as evidence', async () => {
    expect(await call()).toMatchObject({ status: 'ok' });
    expect(await steps()).toMatchObject([{ type: 'canvas', source: 'server', wrote: true, ok: true, objectIds: ['o1'], evidence: true }]);
  });

  it.each([
    ['another person', { userId: 'u2' }],
    ['another session', { sessionId: 's2' }],
    ['another agent', { agent: { id: 'seat:finance', runId: 1 } }],
    ['another workspace', { tenantId: 8 }],
    ['a run that does not exist', { agent: { id: 'writer', runId: 99 } }],
  ])('regression: %s cannot use it, and the board is not touched', async (_who, over) => {
    expect(await call(over)).toMatchObject({ status: 'refused', code: 'run_not_active' });
    expect(runTool).not.toHaveBeenCalled();
  });

  it('regression: a built-in agent\'s run serves it under its seat and under this workspace\'s row, and serves no other workspace\'s', async () => {
    run = (await store.start(7, 'obj-1', { ...record, agentRef: 'seat:finance', agentKind: 'builtin' }, [], at))!;
    for (const id of ['seat:finance', 'cfo-t7']) expect(await call({ agent: { id, runId: run.id } })).toMatchObject({ status: 'ok' });
    for (const id of ['cfo-t8', 'cfo', 'seat:growth']) expect(await call({ agent: { id, runId: run.id } })).toMatchObject({ status: 'refused', code: 'run_not_active' });
  });

  it('stops being served the moment the run is cancelled', async () => {
    await store.move(7, run.id, ['running'], 'cancelled', {}, new Date());
    expect(await call()).toMatchObject({ status: 'refused', code: 'run_not_active' });
    expect(runTool).not.toHaveBeenCalled();
  });

  it('a refusal, a failed tool, a read and a removal that waits are recorded, and none is evidence', async () => {
    runTool
      .mockResolvedValueOnce({ status: 'refused', code: 'access_denied', reason: 'no' })
      .mockResolvedValueOnce({ status: 'ok', revision: 5, written: false, result: { ok: false, error: 'Object not found' } })
      .mockResolvedValueOnce({ status: 'ok', revision: 5, written: false, result: { ok: true } })
      .mockResolvedValueOnce({ status: 'ok', revision: 6, written: true, result: { ok: true, pending: true }, changedIds: ['o1'] });
    for (let n = 0; n < 4; n += 1) await call();
    expect((await steps()).map(({ ok, evidence }) => ({ ok, evidence }))).toEqual([
      { ok: false, evidence: false }, { ok: false, evidence: false }, { ok: true, evidence: false }, { ok: true, evidence: false },
    ]);
  });

  it('regression: a full run refuses a change before it is made, and still serves a read', async () => {
    await store.addSteps(7, run.id, Array.from({ length: RUN_STEPS_MAX }, (_, n) => ({ input: boundedStep({ eventId: `x${n}`, type: 'note', title: 'x' }), ok: true })), at);
    expect(await call()).toMatchObject({ status: 'refused', code: 'run_full' });
    expect(runTool).not.toHaveBeenCalled();
    expect(await call({ tool: 'canvas.board.read', args: {} })).toMatchObject({ status: 'ok' });
    expect(await store.countSteps(7, run.id)).toBe(RUN_STEPS_MAX);
  });

  it('regression: a change whose room kept its stored design is not recorded as done', async () => {
    const rejected = [{ objectId: 'o1', code: 'canvas_room_needs_newer_client', error: 'The room design was kept.' }];
    runTool.mockResolvedValue({ status: 'ok', revision: 5, written: true, result: { ok: true, rejected }, changedIds: [] });
    await call();
    expect(await steps()).toMatchObject([{ ok: false, wrote: false, objectIds: [], evidence: false, detail: 'The room design was kept.' }]);
  });

  it('regression: an approved change that lands in a full run is reported, not dropped silently', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    store.countSteps = async () => RUN_STEPS_MAX;
    const landed = { status: 'ok' as const, revision: 5, written: true, result: { ok: true }, changedIds: ['o1'] };
    await recordCanvasStep({} as never, 7, run.id, input(), landed, store);
    expect(logged).toHaveBeenCalledWith('[caught-error]', expect.objectContaining({ operation: 'recordCanvasStep', message: expect.stringContaining('run_full') }));
    logged.mockClear();
    await recordCanvasStep({} as never, 7, run.id, input(), { ...landed, written: false }, store);
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('regression: a change that landed is answered as done when it could not be recorded', async () => {
    store.addSteps = async () => { throw new Error('the database went away'); };
    store.touch = async () => { throw new Error('the database went away'); };
    expect(await call()).toMatchObject({ status: 'ok', written: true });
  });
});

it('a call outside any run goes straight to the tool, unrecorded', async () => {
  await call({ agent: { id: 'writer' } });
  expect(runTool).toHaveBeenCalledTimes(1);
  expect(await steps()).toEqual([]);
});

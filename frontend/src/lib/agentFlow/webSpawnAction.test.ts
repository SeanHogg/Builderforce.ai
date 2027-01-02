import { describe, expect, it, vi } from 'vitest';
import { createAgentFlowRun, createOwnerFlowState, getRunSnapshot, SPAWN_AGENT_MUTATES } from '@seanhogg/builderforce-brain-embedded';
import { orderSpawnCalls } from '@builderforce/agent-run';
import { CanvasRunAbortedError } from '@/lib/canvasAiErrors';
import { webSpawnAction, type WebCloneChild, type WebSpawnDeps } from './webSpawnAction';

const recorded = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { recorded(what, error); } }));

/** How long a reviewer waits for a writer here: far over what a busy machine can stall a test for. No test waits it out. */
const MAX_WAIT_MS = 3_000;
/** A reviewer that took less did not wait for a writer. */
const NO_WAIT_MS = MAX_WAIT_MS / 2;

const TASK = 'implement the parser module and add tests for it';

/** Models that served each child run key: what the run store would answer (`servedModelsOf`). */
function deps(over: Partial<WebSpawnDeps> = {}, served: Record<string, string[]> = { 'w:1': ['m/writer'] }): WebSpawnDeps & { runClone: ReturnType<typeof vi.fn>; notified: ReturnType<typeof vi.fn> } {
  const notified = vi.fn();
  let n = 0;
  return {
    run: createAgentFlowRun([{ id: 'dev', label: 'dev', available: true, kind: 'workforce' }], { mode: 'auto', disabled: [] }, 'paid'),
    runClone: vi.fn(async () => 'cloned'),
    flow: createOwnerFlowState<string>({
      ownerRequested: () => undefined,
      ownerServed: () => ['m/owner'],
      servedBy: (key) => served[key] ?? [],
      notifySameModel: notified,
      report: vi.fn(),
      pollMs: 2,
      maxWaitMs: MAX_WAIT_MS,
    }),
    nextChild: () => { n += 1; return { key: `w:${n}`, n }; },
    ownerKey: 'canvas:spawn-test',
    ownerPick: {},
    notified,
    ...over,
  } as never;
}

const picked = (d: { runClone: ReturnType<typeof vi.fn> }, call = 0) => (d.runClone.mock.calls[call]![0] as WebCloneChild).pick;

/** How long the last `loopBatch` took end to end (a reviewer stalled on a writer that cannot start shows as the flow's max wait). */
let waited = 0;

/**
 * One batch of `spawn_agent` calls as the kernel drives it: ordered writer-first (`orderSpawnCalls`, when `reorder`), every call REQUESTED
 * before any runs, then ONE call at a time - each told it dispatches next, the next only starting once the previous returned. The web
 * runs a clone inside its call, so this is the order a reviewer must not stall in.
 */
async function loopBatch(action: ReturnType<typeof webSpawnAction>, calls: Array<{ id: string; args: Record<string, unknown> }>, reorder = false): Promise<string[]> {
  const parsed = calls.map((call) => ({ id: call.id, name: 'spawn_agent', args: call.args, raw: { id: call.id, name: 'spawn_agent', arguments: JSON.stringify(call.args) }, malformed: false }));
  if (reorder) orderSpawnCalls(parsed);
  for (const call of parsed) action.onRequested?.(call.args, call.id);
  const started = Date.now();
  const results: string[] = [];
  for (const call of parsed) {
    action.onDispatching?.(call.id);
    results.push(await action.run(call.args));
  }
  action.onSettled?.(parsed.map((call) => call.id));
  waited = Date.now() - started;
  return results;
}

describe('webSpawnAction', () => {
  it('runs a BuilderForce clone in the tab and answers with its report', async () => {
    const d = deps();
    const out = JSON.parse(await webSpawnAction(d).run({ task: TASK, role: 'code', label: 'parser' }));
    expect(out).toMatchObject({ ok: true, report: 'cloned' });
  });

  it('regression: a reviewer clone excludes the models of the owner and of earlier code children', async () => {
    const d = deps();
    const action = webSpawnAction(d);
    await action.run({ task: TASK, role: 'code', label: 'parser' });
    await action.run({ task: TASK, role: 'review' });
    expect(picked(d, 1).excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/writer']));
    expect(picked(d, 1).excludeModelsBinding).toBe(true);
  });

  it('regression: a reviewer spawned in the same batch as a running writer waits for the writer to serve a turn, then excludes its model', async () => {
    const served: Record<string, string[]> = {};
    let finishWriter!: () => void;
    const d = deps({}, served);
    d.runClone.mockImplementationOnce(() => new Promise<string>((resolve) => { finishWriter = () => resolve('written'); }));
    const action = webSpawnAction(d);
    const writer = action.run({ task: TASK, role: 'code', label: 'parser' });
    const reviewer = action.run({ task: TASK, role: 'review' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(d.runClone).toHaveBeenCalledTimes(1);
    served['w:1'] = ['m/late-writer'];
    await reviewer;
    expect(picked(d, 1).excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/late-writer']));
    finishWriter();
    await writer;
  });

  it('regression: a reviewer ordered BEFORE a not-yet-started writer of its batch does not wait for it (the loop runs the calls one after another)', async () => {
    const d = deps({}, {});
    const action = webSpawnAction(d);
    const calls = [{ id: 'rev', args: { task: TASK, role: 'review' } }, { id: 'wr', args: { task: TASK, role: 'code', label: 'parser' } }];
    // The order the kernel hands the surface WITHOUT its spawn reordering: the writer's keyless claim is ordered after the reviewer.
    await loopBatch(action, calls);
    expect(waited).toBeLessThan(NO_WAIT_MS);
    expect(d.runClone.mock.calls.map((call) => (call[0] as WebCloneChild).role)).toEqual(['review', 'code']);
  });

  it('regression: a writer whose spawn is refused before it starts is settled, so a reviewer does not wait for it', async () => {
    const d = deps({}, {});
    const action = webSpawnAction(d);
    // A brief that is only a shell command is what `trivialDelegationRefusal` refuses (`ls` is not a known command head).
    const refused = JSON.parse(await action.run({ task: 'pnpm test', role: 'code' }));
    expect(refused.ok).toBe(false);
    const started = Date.now();
    await action.run({ task: TASK, role: 'review' });
    expect(Date.now() - started).toBeLessThan(NO_WAIT_MS);
    expect(d.runClone).toHaveBeenCalledTimes(1);
  });

  it('regression: a Stop while a reviewer waits for the writers ends the wait and the reviewer is NOT started', async () => {
    const controller = new AbortController();
    const d = deps({ signal: controller.signal }, {});
    d.runClone.mockImplementationOnce(() => new Promise<string>(() => undefined));
    const action = webSpawnAction(d);
    void action.run({ task: TASK, role: 'code', label: 'parser' });
    const reviewer = action.run({ task: TASK, role: 'review' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    controller.abort();
    await expect(reviewer).rejects.toBeInstanceOf(CanvasRunAbortedError);
    expect(d.runClone).toHaveBeenCalledTimes(1);
  });

  it('regression: a reviewer whose pick runs BEFORE the writer starts still waits for it (a direct run with no onRequested claims at run time)', async () => {
    const served: Record<string, string[]> = {};
    let finishWriter!: () => void;
    const d = deps({}, served);
    d.runClone.mockImplementationOnce(() => new Promise<string>((resolve) => { finishWriter = () => resolve('written'); }));
    const action = webSpawnAction(d);
    // No onRequested: each call claims when it RUNS. The writer's claim is made synchronously, so the reviewer asked in the same tick
    // (its pick reaches the flow state before the writer's child has started) already sees a writer in flight.
    const writer = action.run({ task: TASK, role: 'code', label: 'parser' });
    const reviewer = action.run({ task: TASK, role: 'review' });
    expect(d.runClone).not.toHaveBeenCalledWith(expect.objectContaining({ role: 'review' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(d.runClone).toHaveBeenCalledTimes(1);
    served['w:1'] = ['m/late-writer'];
    await reviewer;
    expect(picked(d, 1).excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/late-writer']));
    finishWriter();
    await writer;
  });

  it('regression: with no onRequested there is no order, so every writer counts: a reviewer run FIRST, then a writer, waits for that writer', async () => {
    const served: Record<string, string[]> = {};
    let finishWriter!: () => void;
    const d = deps({}, served);
    d.runClone.mockImplementationOnce(() => new Promise<string>((resolve) => { finishWriter = () => resolve('written'); }));
    const action = webSpawnAction(d);
    // The reviewer is asked first, the writer in the same tick; neither was requested ahead, so the writer claims when it RUNS (unordered).
    const reviewer = action.run({ task: TASK, role: 'review' });
    const writer = action.run({ task: TASK, role: 'code', label: 'parser' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Only the writer's child has started: the reviewer is still waiting on it.
    expect(d.runClone).toHaveBeenCalledTimes(1);
    const writerChild = d.runClone.mock.calls[0]![0] as WebCloneChild;
    expect(writerChild.role).toBe('code');
    // The reviewer's spawn validated first, so it took key w:1; the writer is w:2.
    expect(writerChild.key).toBe('w:2');
    const reviewerSettled = vi.fn();
    void Promise.resolve(reviewer).then(reviewerSettled);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(reviewerSettled).not.toHaveBeenCalled();
    served['w:2'] = ['m/late-writer'];
    await reviewer;
    expect((d.runClone.mock.calls[1]![0] as WebCloneChild).role).toBe('review');
    expect(picked(d, 1).excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/late-writer']));
    finishWriter();
    await writer;
  });

  it('regression: only an editing role is a writer: a review child served models do not exclude a later reviewer', async () => {
    const d = deps({}, { 'w:1': ['m/reviewer-one'] });
    const action = webSpawnAction(d);
    await action.run({ task: TASK, role: 'review' });
    await action.run({ task: TASK, role: 'review' });
    expect(picked(d, 1).excludeModels).not.toContain('m/reviewer-one');
  });

  it('regression: a reviewer under the owner\'s strict model pin (no flow plan) keeps the pin and raises the same-model notice once', async () => {
    const d = deps({ ownerPick: { model: 'm/owner', modelStrict: true } });
    const action = webSpawnAction(d);
    await action.run({ task: TASK, role: 'review' });
    await action.run({ task: TASK, role: 'verify' });
    expect(picked(d, 0)).toMatchObject({ model: 'm/owner', modelStrict: true });
    expect(picked(d, 0).excludeModels ?? []).not.toContain('m/owner');
    expect(d.notified).toHaveBeenCalledTimes(1);
    expect(d.notified).toHaveBeenCalledWith('m/owner');
  });

  it('regression: the DEFAULT path (BuilderForce-only roster, BuilderForce executor + reviewer: a distinct review is demanded) still keeps the owner\'s strict pin and tells once', async () => {
    const d = deps({ run: createAgentFlowRun([], { mode: 'auto', disabled: [] }, 'paid'), ownerPick: { model: 'm/owner', modelStrict: true } });
    const action = webSpawnAction(d);
    await action.run({ task: TASK, role: 'review' });
    await action.run({ task: TASK, role: 'verify' });
    expect(picked(d, 0)).toMatchObject({ model: 'm/owner', modelStrict: true });
    expect(picked(d, 0).excludeModels ?? []).not.toContain('m/owner');
    expect(d.notified).toHaveBeenCalledTimes(1);
    expect(d.notified).toHaveBeenCalledWith('m/owner');
  });

  it('refuses an agent that is not on the roster, naming who is', async () => {
    const out = JSON.parse(await webSpawnAction(deps()).run({ task: TASK, role: 'code', as_agent: 'ghost' }));
    expect(out.ok).toBe(false);
    expect(out.error).toContain('dev');
  });

  it('hands a named workforce agent its slice when the team is running, else says it is not', async () => {
    const out = JSON.parse(await webSpawnAction(deps()).run({ task: TASK, role: 'code', as_agent: 'dev' }));
    expect(out.ok).toBe(false);
    expect(out.error).toContain('not running in this tab');
  });

  it('regression: spawn_agent goes through the approval gate (it mutates, as on the editor)', () => {
    const action = webSpawnAction(deps());
    expect(action.mutates).toBe(true);
    expect(action.mutates).toBe(SPAWN_AGENT_MUTATES);
  });

  it('regression: the tool description names the roster through the shared roster note', () => {
    expect(webSpawnAction(deps()).description).toContain('dev (dev)');
  });

  it('regression: a Stop during a clone child ends the turn: the abort error is rethrown, not turned into a tool result', async () => {
    const d = deps();
    d.runClone.mockRejectedValueOnce(new CanvasRunAbortedError());
    await expect(webSpawnAction(d).run({ task: TASK, role: 'code', label: 'parser' })).rejects.toBeInstanceOf(CanvasRunAbortedError);
    expect(recorded).not.toHaveBeenCalled();
  });

  it('regression: a Stop signalled while a child fails with any error is still the Stop (rethrown)', async () => {
    const controller = new AbortController();
    const d = deps({ signal: controller.signal });
    d.runClone.mockImplementationOnce(async () => { controller.abort(); throw new Error('run stopped'); });
    await expect(webSpawnAction(d).run({ task: TASK, role: 'code', label: 'parser' })).rejects.toThrow('run stopped');
  });

  it('regression: any other child failure is REPORTED and read by the owner as the tool result', async () => {
    recorded.mockClear();
    const d = deps();
    d.runClone.mockRejectedValueOnce(new Error('no model could take it'));
    const out = JSON.parse(await webSpawnAction(d).run({ task: TASK, role: 'code', label: 'parser' }));
    expect(out).toMatchObject({ ok: false, error: 'no model could take it' });
    expect(recorded).toHaveBeenCalledTimes(1);
  });

  it('regression: a reviewer pinned to the model that served the writer keeps the pin and raises the same-model notice once', async () => {
    const pinned = createAgentFlowRun([], { mode: 'manual', disabled: [], reviewer: 'builderforce', reviewerModel: { mode: 'model', model: 'm/writer' } }, 'paid');
    const d = deps({ run: pinned });
    const action = webSpawnAction(d);
    await action.run({ task: TASK, role: 'code', label: 'parser' });
    await action.run({ task: TASK, role: 'review' });
    await action.run({ task: TASK, role: 'verify' });
    expect(picked(d, 1)).toMatchObject({ model: 'm/writer', modelStrict: true });
    expect(d.notified).toHaveBeenCalledTimes(1);
    expect(d.notified).toHaveBeenCalledWith('m/writer');
  });

  describe('AE-G089: the writer is claimed when the spawn is REQUESTED, before approval', () => {
    it('regression: a [review, code] batch driven in the real sequential loop order runs the writer first, with no wait, and the reviewer excludes its model', async () => {
      const d = deps({}, { 'w:1': ['m/writer'] });
      const action = webSpawnAction(d);
      // The model listed the reviewer first. The kernel orders the batch writer-first, requests it, then dispatches ONE call at a time
      // (the web runs the clone inside its call): the reviewer must never wait on a writer that cannot start until it returns.
      await loopBatch(action, [{ id: 'rev', args: { task: TASK, role: 'review' } }, { id: 'wr', args: { task: TASK, role: 'code', label: 'parser' } }], true);
      expect(waited).toBeLessThan(NO_WAIT_MS);
      expect(d.runClone.mock.calls.map((call) => (call[0] as WebCloneChild).role)).toEqual(['code', 'review']);
      expect(picked(d, 1).excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/writer']));
      expect(picked(d, 1).excludeModelsBinding).toBe(true);
    });

    it('regression: a claim is matched by its tool_call id, so a gate that rewrote the arguments still hands the writer its claim', async () => {
      const d = deps({}, { 'w:1': ['m/writer'] });
      const action = webSpawnAction(d);
      action.onRequested?.({ task: TASK, role: 'code', label: 'parser' }, 'wr');
      action.onDispatching?.('wr');
      await action.run({ task: `${TASK} (rewritten by a directive)`, role: 'code', label: 'parser' });
      // The claim was TAKEN (not left behind and made a second time): nothing is left for a reviewer to wait on, with no step end to settle it.
      const started = Date.now();
      await action.run({ task: TASK, role: 'review' });
      expect(Date.now() - started).toBeLessThan(NO_WAIT_MS);
    });

    it('regression: a writer call the step skipped (never ran) is settled by the step, so a later reviewer does not wait', async () => {
      const d = deps({}, {});
      const action = webSpawnAction(d);
      action.onRequested?.({ task: TASK, role: 'code', label: 'parser' }, 'wr');
      action.onSettled?.(['wr']);
      const started = Date.now();
      await action.run({ task: TASK, role: 'review' });
      expect(Date.now() - started).toBeLessThan(NO_WAIT_MS);
    });

    it('regression: a declined writer settles its claim, so a reviewer does not wait for it', async () => {
      const d = deps({}, {});
      const action = webSpawnAction(d);
      const writerArgs = { task: TASK, role: 'code', label: 'parser' };
      action.onRequested?.(writerArgs);
      action.onAbandoned?.(writerArgs);
      const started = Date.now();
      await action.run({ task: TASK, role: 'review' });
      expect(Date.now() - started).toBeLessThan(NO_WAIT_MS);
    });

    it('a non-editing role or a named agent claims nothing ahead', async () => {
      const d = deps({}, {});
      const action = webSpawnAction(d);
      action.onRequested?.({ task: TASK, role: 'review' });
      action.onRequested?.({ task: TASK, role: 'code', as_agent: 'dev' });
      const started = Date.now();
      await action.run({ task: TASK, role: 'review' });
      expect(Date.now() - started).toBeLessThan(NO_WAIT_MS);
    });

    it('regression: a spawn the web refuses uses no child ordinal (allocated only once validation passes)', async () => {
      const d = deps();
      const action = webSpawnAction(d);
      const refusedArgs = { task: 'pnpm test', role: 'code' };
      action.onRequested?.(refusedArgs);
      expect(JSON.parse(await action.run(refusedArgs)).ok).toBe(false);
      await action.run({ task: TASK, role: 'code', label: 'parser' });
      expect((d.runClone.mock.calls[0]![0] as WebCloneChild)).toMatchObject({ key: 'w:1', n: 1 });
    });

    it('regression: a claim no call took is settled when the turn ends (the flow disposes)', async () => {
      const d = deps({}, {});
      const action = webSpawnAction(d);
      action.onRequested?.({ task: TASK, role: 'code', label: 'parser' });
      d.flow.dispose();
      const started = Date.now();
      await action.run({ task: TASK, role: 'review' });
      expect(Date.now() - started).toBeLessThan(NO_WAIT_MS);
    });
  });

  describe('the owner run lists its clone children (AE-G106: the web world shows them)', () => {
    it('regression: a clone child is listed on the owner\'s snapshot with its role while it runs, then done; a failed one is failed', async () => {
      const ownerKey = 'canvas:ae-g106';
      let finish!: (report: string) => void;
      const d = deps({ ownerKey });
      d.runClone.mockImplementationOnce(() => new Promise<string>((resolve) => { finish = resolve; }));
      d.runClone.mockImplementationOnce(async () => { throw new Error('model refused'); });
      const action = webSpawnAction(d);
      const writing = action.run({ task: TASK, role: 'code', label: 'parser' });
      await vi.waitFor(() => expect(getRunSnapshot(ownerKey).children).toEqual([{ key: 'w:1', ownerKey, role: 'code', label: 'parser', state: 'running' }]));
      finish('written');
      await writing;
      await action.run({ task: TASK, role: 'review', label: 'review the parser' });
      expect(getRunSnapshot(ownerKey).children?.map((child) => [child.key, child.role, child.state])).toEqual([['w:1', 'code', 'done'], ['w:2', 'review', 'failed']]);
    });
  });
});

import { describe, expect, it, vi } from 'vitest';
import { createAgentFlowRun, createOwnerFlowState, SPAWN_AGENT_MUTATES } from '@seanhogg/builderforce-brain-embedded';
import { CanvasRunAbortedError } from '@/lib/canvasAiErrors';
import { webSpawnAction, type WebCloneChild, type WebSpawnDeps } from './webSpawnAction';

const recorded = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { recorded(what, error); } }));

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
      maxWaitMs: 50,
    }),
    nextChild: () => { n += 1; return { key: `w:${n}`, n }; },
    ownerPick: {},
    notified,
    ...over,
  } as never;
}

const picked = (d: { runClone: ReturnType<typeof vi.fn> }, call = 0) => (d.runClone.mock.calls[call]![0] as WebCloneChild).pick;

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

  it('regression: a reviewer whose pick runs BEFORE the writer starts still waits for it (the writer is claimed when requested)', async () => {
    const served: Record<string, string[]> = {};
    let finishWriter!: () => void;
    const d = deps({}, served);
    d.runClone.mockImplementationOnce(() => new Promise<string>((resolve) => { finishWriter = () => resolve('written'); }));
    const action = webSpawnAction(d);
    // The reviewer is requested first, the writer right after, in the same batch.
    const reviewer = action.run({ task: TASK, role: 'review' });
    const writer = action.run({ task: TASK, role: 'code', label: 'parser' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(d.runClone).toHaveBeenCalledTimes(1);
    served['w:1'] = ['m/early-writer'];
    await reviewer;
    expect(picked(d, 1).excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/early-writer']));
    finishWriter();
    await writer;
  });

  it('regression: a writer whose spawn is refused before it starts is settled, so a reviewer does not wait for it', async () => {
    const d = deps({}, {});
    const action = webSpawnAction(d);
    const refused = JSON.parse(await action.run({ task: 'ls', role: 'code' }));
    expect(refused.ok).toBe(false);
    const started = Date.now();
    await action.run({ task: TASK, role: 'review' });
    expect(Date.now() - started).toBeLessThan(40);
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

  it('regression: only an editing role is a writer: a review child served models do not exclude a later reviewer', async () => {
    const d = deps({}, { 'w:1': ['m/reviewer-one'] });
    const action = webSpawnAction(d);
    await action.run({ task: TASK, role: 'review' });
    await action.run({ task: TASK, role: 'review' });
    expect(picked(d, 1).excludeModels).not.toContain('m/reviewer-one');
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
});

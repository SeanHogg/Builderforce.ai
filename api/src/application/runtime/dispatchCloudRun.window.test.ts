/**
 * The dispatch window at the choke point: where `dispatchCloudRunForTask` takes its slot, who it
 * applies to, and what each caller is told. The window itself is covered in dispatchWindow.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const preAdmitRun = vi.fn();
const admitDispatchWindow = vi.fn();
const recordAutoRunSkip = vi.fn(async (..._a: unknown[]) => undefined);

vi.mock('./dispatchAdmission', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./dispatchAdmission')>();
  return { ...actual, preAdmitRun: (...a: unknown[]) => preAdmitRun(...a), admitCloudRun: async () => null };
});
vi.mock('./dispatchWindow', () => ({ admitDispatchWindow: (...a: unknown[]) => admitDispatchWindow(...a) }));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: async () => undefined }));
vi.mock('./cloudAgent/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudAgent/agent')>()),
  resolveCloudAgent: async () => ({ ref: 'agent-1', label: 'Ada', engine: 'v2', active: true, runtimeSupport: 'both', runtimeSurface: 'durable', baseModel: 'm' }),
  agentAllowsHostExecution: () => true,
}));
vi.mock('./cloudAgent/prd', () => ({ ensureTaskPrd: async () => '# prd' }));
vi.mock('../tenant/featureEntitlements', () => ({ tenantHasFeature: async () => false }));
vi.mock('../repos/resolveDefaultRepo', () => ({ resolveDefaultRepoForTask: async () => null, resolveDefaultRepoForProject: async () => null }));
vi.mock('../artifact/resolveArtifacts', () => ({ resolveArtifacts: async () => undefined }));
vi.mock('./executionEvents', () => ({ notifyExecutionSubscribers: () => undefined }));
vi.mock('./defaultCloudAgent', () => ({ resolveDefaultCloudAgentRef: async () => ({ ref: null, reason: 'none' }), UNATTRIBUTED_RUN_MESSAGE: { none: 'x' } }));
vi.mock('./cloudRunLedger', () => ({ enforceCloudRunCap: async () => ({ allowed: true }) }));
vi.mock('./githubActionsDispatch', () => ({ dispatchGithubActionsRun: vi.fn(), githubActionsAvailable: async () => false }));
vi.mock('../llm/projectEvermind', () => ({ resolveProjectInferenceModel: async () => undefined }));
vi.mock('./agentExecutionGate', () => ({ agentExecutionEnabledCached: async () => true }));
vi.mock('../kanban/managedExecutionGuard', () => ({ authorizeManagedTaskExecution: async () => ({ allowed: true }) }));
vi.mock('./autoRunSkipLedger', () => ({
  recordAutoRunSkip: (...a: unknown[]) => recordAutoRunSkip(...a),
  clearAutoRunSkip: async () => undefined,
}));

const { dispatchCloudRunForTask } = await import('./dispatchCloudRun');

const FULL = { code: 'dispatch_window_full', limit: 25, resetsAt: '2026-12-06T10:05:00.000Z', message: 'Window full.' } as const;

function makeDb(): Db {
  const taskRow = {
    id: 42, title: 'T', description: null, assignedAgentRef: 'agent-1', assignedUserId: null,
    status: 'todo', priority: 'medium', projectId: 2, assignedAgentHostId: null,
  };
  return {
    select: (fields: Record<string, unknown>) => {
      const rows = 'title' in fields ? [taskRow] : [{ id: 7 }];
      const chain: Record<string, unknown> = {};
      for (const m of ['from', 'innerJoin', 'where', 'limit', 'orderBy']) chain[m] = () => chain;
      chain.then = (resolve: (v: unknown) => unknown) => resolve(rows);
      return chain;
    },
    update: () => ({ set: () => ({ where: () => Promise.resolve([]) }) }),
  } as unknown as Db;
}

function makeRuntime() {
  const execution = { id: 99, status: 'pending', toPlain: () => ({ id: 99, status: 'pending' }) };
  return {
    submit: vi.fn(async () => execution),
    getExecution: vi.fn(async () => execution),
    update: vi.fn(async () => execution),
    listByTask: vi.fn(async () => []),
  };
}

const call = (runtime: ReturnType<typeof makeRuntime>, over: Record<string, unknown> = {}) =>
  dispatchCloudRunForTask({} as never, makeDb(), runtime as never, () => undefined, { taskId: 42, tenantId: 1, submittedBy: 'system:lane-auto', ...over });

beforeEach(() => {
  preAdmitRun.mockReset().mockResolvedValue(null);
  admitDispatchWindow.mockReset().mockResolvedValue(null);
  recordAutoRunSkip.mockClear();
});

describe('dispatchCloudRunForTask: the dispatch window', () => {
  it('regression: an autonomous dispatch with a full window is `deferred`, creates no run and leaves nothing for the breaker', async () => {
    admitDispatchWindow.mockResolvedValue(FULL);
    const runtime = makeRuntime();
    const out = await call(runtime);
    expect(out).toMatchObject({ executionId: null, deferred: true, refusal: { reason: 'dispatch_window_full' } });
    expect(runtime.submit).not.toHaveBeenCalled();
    expect(runtime.update).not.toHaveBeenCalled();
    expect(admitDispatchWindow).toHaveBeenCalledWith(expect.anything(), 1);
  });

  it('regression: Run now (force) is never held to the dispatch window and never spends a slot', async () => {
    admitDispatchWindow.mockResolvedValue(FULL);
    await call(makeRuntime(), { force: true });
    expect(admitDispatchWindow).not.toHaveBeenCalled();
  });

  it('takes its slot AFTER the cheaper refusals: a dispatch the live-run check refuses spends none', async () => {
    preAdmitRun.mockResolvedValue({ code: 'execution_already_live', taskId: 42, executionId: 7, status: 'running', message: 'live' });
    await call(makeRuntime());
    expect(admitDispatchWindow).not.toHaveBeenCalled();
  });

  it('lets the dispatch through while the window has room', async () => {
    const runtime = makeRuntime();
    await call(runtime).catch(() => undefined); // past the window the dispatch goes on to submit
    expect(admitDispatchWindow).toHaveBeenCalledTimes(1);
    expect(runtime.submit).toHaveBeenCalledTimes(1);
  });
});

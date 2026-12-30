/**
 * Commit 710a92285: a host-bound run whose host does not take it falls back to the cloud, and when a real
 * cloud executor exists it is held to the same model-entitlement check as a run that was cloud-bound from
 * the start. (The no-executor case ends as 'runtime unavailable' and is covered in
 * dispatchCloudRun.admission.test.ts.)
 *
 * The GitHub Actions surface cannot be reached from a host-bound run: `resolveCloudSurface` only yields
 * `github_actions` when no host is pinned, so `wantsGithubActions` is never true on this path.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const preflightDispatchEntitlements = vi.fn();
const recordCloudToolEvent = vi.fn(async (..._a: unknown[]) => undefined);
const ensureTaskPrd = vi.fn(async (..._a: unknown[]) => '# prd');

vi.mock('./dispatchEntitlements', () => ({ preflightDispatchEntitlements: (...a: unknown[]) => preflightDispatchEntitlements(...a) }));
vi.mock('./dispatchAdmission', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./dispatchAdmission')>();
  return { ...actual, preAdmitRun: async () => null, admitCloudRun: async () => null };
});
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: (...a: unknown[]) => recordCloudToolEvent(...a) }));
vi.mock('./cloudAgent/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudAgent/agent')>()),
  resolveCloudAgent: async () => ({ ref: 'agent-1', label: 'Ada', engine: 'v2', active: true, runtimeSupport: 'both', runtimeSurface: 'durable', baseModel: 'm' }),
  agentAllowsHostExecution: () => true,
}));
vi.mock('./cloudAgent/prd', () => ({ ensureTaskPrd: (...a: unknown[]) => ensureTaskPrd(...a) }));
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
vi.mock('./autoRunSkipLedger', () => ({ recordAutoRunSkip: async () => undefined, clearAutoRunSkip: async () => undefined }));

const { dispatchCloudRunForTask } = await import('./dispatchCloudRun');

const notEntitled = { reason: 'model_not_entitled', message: 'The pinned model is not on this plan.' } as const;

function makeDb({ pinnedHost = true }: { pinnedHost?: boolean } = {}): Db {
  const taskRow = {
    id: 42, title: 'T', description: null, assignedAgentRef: 'agent-1', assignedUserId: null,
    status: 'todo', priority: 'medium', projectId: 2, assignedAgentHostId: pinnedHost ? 7 : null,
  };
  return {
    select: (fields: Record<string, unknown>) => {
      const rows = 'title' in fields ? [taskRow] : pinnedHost ? [{ id: 7 }] : [];
      const chain: Record<string, unknown> = {};
      for (const m of ['from', 'innerJoin', 'where', 'limit', 'orderBy']) chain[m] = () => chain;
      chain.then = (resolve: (v: unknown) => unknown) => resolve(rows);
      return chain;
    },
    update: () => ({ set: () => ({ where: () => Promise.resolve([]) }) }),
  } as unknown as Db;
}

function makeRuntime() {
  const execution = { id: 99, status: 'pending', toPlain: () => ({ id: 99, status: 'pending', submittedBy: 'system:lane-auto' }) };
  const failed = { id: 99, status: 'failed', toPlain: () => ({ id: 99, status: 'failed' }) };
  return {
    submit: vi.fn(async () => execution),
    getExecution: vi.fn(async () => failed),
    update: vi.fn(async () => failed),
    listByTask: vi.fn(async () => []),
  };
}

beforeEach(() => {
  preflightDispatchEntitlements.mockReset().mockResolvedValue(null);
  recordCloudToolEvent.mockClear();
  ensureTaskPrd.mockClear();
});

// Offline host: the relay answers 409, so delivery fails and the run falls back to the cloud.
function makeEnv(runnerFetch = vi.fn(async () => new Response('{}', { status: 200 }))) {
  return {
    AGENT_HOST_RELAY: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response('{}', { status: 409 }) }) },
    CLOUD_RUNNER: { idFromName: (n: string) => n, idFromString: (n: string) => n, get: () => ({ fetch: runnerFetch }) },
  };
}

const dispatchParams = { taskId: 42, tenantId: 1, submittedBy: 'system:lane-auto', force: true };

describe('dispatchCloudRunForTask host fallback entitlement', () => {
  it('regression: a host-bound run that falls back to a real cloud runner is still refused when the model is not entitled', async () => {
    const runnerFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    const env = makeEnv(runnerFetch);
    const runtime = makeRuntime();
    const waitUntil = vi.fn();
    // The first entitlement look is the pre-row cloud-bound one (skipped: host pinned); only the fallback look refuses.
    preflightDispatchEntitlements.mockResolvedValue(notEntitled);

    const out = await dispatchCloudRunForTask(env as never, makeDb(), runtime as never, waitUntil, dispatchParams);

    expect(out).toEqual({ executionId: null, refusal: { reason: 'model_not_entitled', message: notEntitled.message } });
    expect(preflightDispatchEntitlements).toHaveBeenCalledTimes(1);
    expect(runtime.update).toHaveBeenCalledWith(99, expect.objectContaining({ status: 'failed', errorMessage: notEntitled.message }));
    expect(recordCloudToolEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toolName: 'runtime.route', detail: { reason: 'model_not_entitled' } }));
    // The PRD is drafted BEFORE host delivery (see dispatchCloudRun.prd.test.ts), so the refusal cannot precede
    // it, but the fallback does not draft it a second time.
    expect(ensureTaskPrd).toHaveBeenCalledTimes(1);
    // Nothing else was started: no background orchestration, no call into the durable runner.
    expect(waitUntil).not.toHaveBeenCalled();
    expect(runnerFetch).not.toHaveBeenCalled();
  });

  it('drafts the PRD once when an offline host falls back to a cloud run that starts', async () => {
    const waitUntil = vi.fn();

    const out = await dispatchCloudRunForTask(makeEnv() as never, makeDb(), makeRuntime() as never, waitUntil, dispatchParams);

    expect(out).toMatchObject({ executionId: 99 });
    expect(ensureTaskPrd).toHaveBeenCalledTimes(1);
    expect(waitUntil).toHaveBeenCalled();
  });

  it('never drafts a PRD for a cloud-bound run the choke point refuses', async () => {
    // The pre-row look passes; the choke point's look (after the row exists) refuses.
    preflightDispatchEntitlements.mockResolvedValueOnce(null).mockResolvedValueOnce(notEntitled);
    const runtime = makeRuntime();

    await dispatchCloudRunForTask(makeEnv() as never, makeDb({ pinnedHost: false }), runtime as never, vi.fn(), dispatchParams);

    expect(preflightDispatchEntitlements).toHaveBeenCalledTimes(2);
    expect(runtime.update).toHaveBeenCalledWith(99, expect.objectContaining({ status: 'failed', errorMessage: notEntitled.message }));
    expect(ensureTaskPrd).not.toHaveBeenCalled();
  });
});

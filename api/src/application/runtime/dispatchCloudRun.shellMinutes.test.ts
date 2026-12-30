/**
 * A cloud run that needs a shell, in a workspace with no container minutes left and no credits for more, is
 * refused AT DISPATCH with the plan-limit refusal (the route answers 402 and the client opens the wall). A run
 * that needs no shell is admitted without the gate being consulted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const gate = vi.fn(async (..._a: unknown[]): Promise<unknown> => null);
const recordCloudToolEvent = vi.fn(async (..._a: unknown[]) => undefined);

vi.mock('../credits/containerMinutesGate', () => ({ containerMinutesGate: { check: (...a: unknown[]) => gate(...a), settleSpan: vi.fn() } }));
vi.mock('./dispatchEntitlements', () => ({ preflightDispatchEntitlements: async () => null }));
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
vi.mock('./autoRunSkipLedger', () => ({ recordAutoRunSkip: async () => undefined, clearAutoRunSkip: async () => undefined }));

const { dispatchCloudRunForTask } = await import('./dispatchCloudRun');

const REFUSAL = { code: 'container_minutes_exhausted', plan: 'pro', used: 500, limit: 500, unit: 'minutes', actions: ['upgrade', 'buy_credits'] };

function makeDb(title: string): Db {
  const taskRow = {
    id: 42, title, description: null, assignedAgentRef: 'agent-1', assignedUserId: null,
    status: 'todo', priority: 'medium', projectId: 2, assignedAgentHostId: null,
  };
  return {
    select: (fields: Record<string, unknown>) => {
      const rows = 'title' in fields ? [taskRow] : [];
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

const env = {
  AGENT_CONTAINER: { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response('') }) },
  CLOUD_RUNNER: { idFromName: (n: string) => n, idFromString: (n: string) => n, get: () => ({ fetch: async () => new Response('{}', { status: 200 }) }) },
};
const params = { taskId: 42, tenantId: 1, submittedBy: 'system:lane-auto', force: true };

beforeEach(() => {
  gate.mockReset().mockResolvedValue(null);
  recordCloudToolEvent.mockClear();
});

describe('dispatchCloudRunForTask: container minutes', () => {
  it('regression: dispatching a shell run with no container minutes and no credits is a 402 container_minutes_exhausted', async () => {
    gate.mockResolvedValue(REFUSAL);
    const runtime = makeRuntime();
    const waitUntil = vi.fn();

    const out = await dispatchCloudRunForTask(env as never, makeDb('Fix the failing unit tests'), runtime as never, waitUntil, params);

    expect(out).toMatchObject({
      executionId: null,
      refusal: { reason: 'container_minutes_exhausted', message: expect.stringMatching(/^container_minutes_exhausted: /), planLimit: REFUSAL },
    });
    expect(runtime.update).toHaveBeenCalledWith(99, expect.objectContaining({ status: 'failed', errorMessage: expect.stringMatching(/^container_minutes_exhausted: /) }));
    expect(waitUntil).not.toHaveBeenCalled(); // nothing was started
  });

  it('a run that needs no shell is admitted without consulting the gate', async () => {
    const out = await dispatchCloudRunForTask(env as never, makeDb('Update the pricing page headline'), makeRuntime() as never, vi.fn(), params);

    expect(out).toMatchObject({ executionId: 99 });
    expect(gate).not.toHaveBeenCalled();
  });

  it('a shell run with minutes left is admitted', async () => {
    const out = await dispatchCloudRunForTask(env as never, makeDb('Fix the failing unit tests'), makeRuntime() as never, vi.fn(), params);

    expect(out).toMatchObject({ executionId: 99 });
    expect(gate).toHaveBeenCalledTimes(1);
  });
});

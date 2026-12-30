/**
 * HOST-G015: a write-scoped run (a ticket with `tasks.write_paths`) runs ONLY where the scope is
 * enforced — the cloud run host. A pinned On-Prem host enforces nothing (it runs the engine natively
 * with its own shell), so `startDispatchedExecution` passes it over and says why on the timeline.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const recordCloudToolEvent = vi.fn(async (..._a: unknown[]) => undefined);
const kickoffCloudExecutor = vi.fn();

vi.mock('./cloudExecutorKickoff', () => ({ kickoffCloudExecutor: (...a: unknown[]) => kickoffCloudExecutor(...a) }));
vi.mock('./cloudStartPreflight', () => ({
  cloudStartGuards: () => ({ checkCloudStart: async () => null, refuseCloudStart: vi.fn() }),
}));
vi.mock('./dispatchAdmission', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./dispatchAdmission')>();
  return { ...actual, admitCloudRun: async () => null };
});
vi.mock('./runAttribution', () => ({ pinTaskRepoSelection: async () => undefined, attributeRunToAgent: async () => undefined }));
vi.mock('./cloudAgent/prd', () => ({ ensureTaskPrd: async () => '# prd' }));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: (...a: unknown[]) => recordCloudToolEvent(...a) }));
vi.mock('./cloudAgent/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudAgent/agent')>()),
  resolveCloudAgent: async () => ({
    ref: 'agent-1', label: 'Ada', engine: 'v2', active: true, runtimeSupport: 'both', runtimeSurface: 'durable', baseModel: 'gpt-4o',
  }),
  agentAllowsHostExecution: (s: string | undefined) => s !== 'cloud',
}));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: vi.fn(),
  reportedFallback: (fallback: unknown) => () => fallback,
}));
vi.mock('../tenant/featureEntitlements', () => ({ tenantHasFeature: async () => false }));
vi.mock('../repos/resolveDefaultRepo', () => ({ resolveDefaultRepoForTask: async () => null, resolveDefaultRepoForProject: async () => null }));
vi.mock('../artifact/resolveArtifacts', () => ({ resolveArtifacts: async () => undefined }));
vi.mock('./executionEvents', () => ({ notifyExecutionSubscribers: () => undefined }));
vi.mock('./defaultCloudAgent', () => ({
  resolveDefaultCloudAgentRef: async () => ({ ref: null, reason: 'none' }),
  UNATTRIBUTED_RUN_MESSAGE: { none: 'unattributed' },
}));
vi.mock('./cloudRunLedger', () => ({ enforceCloudRunCap: async () => ({ allowed: true }) }));
vi.mock('./githubActionsDispatch', () => ({ dispatchGithubActionsRun: vi.fn() }));
vi.mock('../llm/projectEvermind', () => ({ resolveProjectInferenceModel: async () => undefined }));

const { startDispatchedExecution } = await import('./dispatchCloudRun');

const PROPOSALS = ['.builderforce/conversion/proposed/'];
const taskRow = {
  id: 42, title: 'Convert the server', description: null, assignedAgentHostId: 7, assignedAgentRef: 'agent-1',
  assignedUserId: null, priority: 'medium' as const, projectId: 2, writePaths: null as unknown,
};
const conversionTask = { ...taskRow, writePaths: PROPOSALS };
const submitted = { id: 99, status: 'queued', toPlain: () => ({ id: 99, status: 'queued', payload: JSON.stringify({ cloudAgentRef: 'agent-1' }) }) };

function hostEnv() {
  const hostFetches: string[] = [];
  const env = {
    UPLOADS: {},
    AGENT_HOST_RELAY: {
      idFromName: (n: string) => n,
      get: () => ({
        fetch: async (url: string) => {
          hostFetches.push(url);
          return new Response('ok', { status: 200 });
        },
      }),
    },
  } as never;
  return { env, hostFetches };
}

/** Every select answers the host lookup; one asking for `writePaths` (the ticket read) answers `h.stored`. */
const h = { stored: null as unknown, ticketReads: 0 };
const db = {
  select: (fields?: Record<string, unknown>) => ({
    from: () => ({
      where: () => {
        if (fields && 'writePaths' in fields) { h.ticketReads += 1; return Promise.resolve([{ writePaths: h.stored }]); }
        return Promise.resolve([{ id: 7 }]);
      },
    }),
  }),
  update: () => ({ set: () => ({ where: () => Promise.resolve([]) }) }),
} as unknown as Db;
const runtime = { getExecution: async () => submitted, update: async () => undefined } as never;

const routeReasons = () => recordCloudToolEvent.mock.calls
  .map((c) => c[1] as { toolName: string; detail?: { reason?: string } })
  .filter((e) => e.toolName === 'runtime.route')
  .map((e) => e.detail?.reason);

describe('startDispatchedExecution — a write-scoped run never reaches an On-Prem host', () => {
  beforeEach(() => {
    recordCloudToolEvent.mockClear();
    kickoffCloudExecutor.mockClear();
    h.stored = null;
    h.ticketReads = 0;
  });

  it('regression: a conversion ticket (tasks.write_paths) pinned to a host is forced to the cloud, and the timeline says why', async () => {
    const { env, hostFetches } = hostEnv();

    await startDispatchedExecution(env, db, runtime, vi.fn(), 1, submitted, conversionTask, undefined);

    // The row already carried the column: no second read.
    expect(h.ticketReads).toBe(0);
    expect(hostFetches).toEqual([]);
    expect(kickoffCloudExecutor).toHaveBeenCalledTimes(1);
    expect(routeReasons()).toEqual(['run is write-scoped; pinned host cannot enforce it']);
  });

  it('regression: a payload allowlist alone also keeps the run off the host', async () => {
    const { env, hostFetches } = hostEnv();
    const scoped = { ...submitted, toPlain: () => ({ id: 99, status: 'queued', payload: JSON.stringify({ cloudAgentRef: 'agent-1', writePaths: ['docs/'] }) }) };

    await startDispatchedExecution(env, db, runtime, vi.fn(), 1, scoped, taskRow, undefined);

    expect(hostFetches).toEqual([]);
    expect(kickoffCloudExecutor).toHaveBeenCalledTimes(1);
  });

  it('an ordinary task pinned to a host is still delivered to it', async () => {
    const { env, hostFetches } = hostEnv();

    await startDispatchedExecution(env, db, runtime, vi.fn(), 1, submitted, taskRow, undefined);

    expect(hostFetches.length).toBeGreaterThan(0);
    expect(kickoffCloudExecutor).not.toHaveBeenCalled();
    expect(routeReasons()).toEqual([]);
  });

  it('regression: a row loaded WITHOUT the column (a follow-up or route caller) reads it from the ticket', async () => {
    const { env, hostFetches } = hostEnv();
    h.stored = PROPOSALS;
    const { writePaths: _omitted, ...rowWithoutColumn } = taskRow;

    await startDispatchedExecution(env, db, runtime, vi.fn(), 1, submitted, rowWithoutColumn, undefined);

    expect(h.ticketReads).toBe(1);
    expect(hostFetches).toEqual([]);
    expect(kickoffCloudExecutor).toHaveBeenCalledTimes(1);
  });

  it('an unpinned run never reads the ticket for its scope', async () => {
    const { env } = hostEnv();
    const { writePaths: _omitted, ...rowWithoutColumn } = taskRow;

    await startDispatchedExecution(env, db, runtime, vi.fn(), 1, submitted, { ...rowWithoutColumn, assignedAgentHostId: null }, undefined);

    expect(h.ticketReads).toBe(0);
  });
});

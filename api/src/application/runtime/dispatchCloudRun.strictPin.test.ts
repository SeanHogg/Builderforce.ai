/**
 * The strict-pin seam at the dispatch choke point (pipeline-bench D4 / B1, SF2-SF3): a host-bound dispatch decides its model's
 * strictness by THE decision the cloud run makes (`decideStrictPin`) over the model the cloud run would run on (the caller's pin,
 * else the agent's base model, else the project's Evermind head, strict only when it clears the coding gate); a cloud-bound
 * dispatch makes no lookup; a failed lookup is reported and leaves the payload soft.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const h = vi.hoisted(() => ({
  decided: [] as Array<string | undefined>,
  /** When set, the decision is stubbed to stamp strict; otherwise the real decision runs. */
  stampStrict: false,
  evermindHead: undefined as string | undefined,
  credentialsFail: false,
  qualifiedHeads: new Set<string>(),
  /** Heads that cannot call tools: never pinned, even when the coding gate qualified them. */
  toolless: new Set<string>(),
  gateLookups: 0,
  /** The payload each cloud start guard / cloud kickoff was handed. */
  cloudPayloads: [] as Array<string | undefined>,
  kickoffPayloads: [] as Array<string | undefined>,
  tenantModels: new Map<string, { baseModel: string; directives: string | null }>(),
  prdModels: [] as Array<string | undefined>,
}));

const resolveCloudAgent = vi.fn();
const reportCaughtError = vi.fn();
// As in production (`purpose: 'coding'`): the project head is returned only when the coding gate qualified it.
const resolveProjectInferenceModel = vi.fn(async (..._a: unknown[]) =>
  (h.evermindHead && h.qualifiedHeads.has(h.evermindHead) ? h.evermindHead : undefined));

vi.mock('./dispatchStrictPin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./dispatchStrictPin')>();
  return {
    ...actual,
    strictPinnedPayload: async (env: never, db: never, tenantId: number, payload: string | undefined, opts?: { qualifiedEvermindHead?: string }) => {
      h.decided.push(payload);
      return h.stampStrict ? actual.withDispatchDecision(payload, { strict: true }) : actual.strictPinnedPayload(env, db, tenantId, payload, opts);
    },
  };
});
// The ONE Evermind coding-pin decision (`evermindCodingPin.ts`), stubbed at its gate: only heads in `qualifiedHeads` clear it,
// and a head in `toolless` is never pinned.
vi.mock('../llm/evermindCodingPin', () => {
  const pinOf = (model: string, evermindCoding: { model: string; qualified: boolean } | undefined) =>
    ({ ...(evermindCoding ? { evermindCoding } : {}), ...(evermindCoding?.qualified && !h.toolless.has(model) ? { pinned: model } : {}) });
  return {
    evermindCodingPinOf: pinOf,
    resolveEvermindCodingPin: async (_env: unknown, _db: unknown, _tenantId: number, model: string | null | undefined) => {
      if (typeof model !== 'string' || !model.startsWith('evermind/')) return {};
      h.gateLookups += 1;
      return pinOf(model, { model, qualified: h.qualifiedHeads.has(model) });
    },
  };
});
vi.mock('./cloudAgent/routing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./cloudAgent/routing')>();
  return {
    ...actual,
    resolveCloudRouting: async () => ({ effectivePlan: 'free', premiumOverride: false, premiumEntitled: false, isSuperadmin: false }),
  };
});
// The credential read can fail (its configured-provider list is fatal by design); `resolveCloudRouting` never throws.
vi.mock('../llm/resolveTenantLlmCredentials', () => ({
  resolveTenantLlmCredentials: async () => {
    if (h.credentialsFail) throw new Error('credential lookup down');
    return { vendorKeys: {}, registeredModels: [] };
  },
}));
// The tenant inputs are cached per tenant in production; each test here sets its own, so the cache reads through.
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
}));
// The cloud start past the decision point is not this file's subject: admission admits, and the cloud start refuses cleanly.
vi.mock('./dispatchAdmission', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./dispatchAdmission')>()),
  admitCloudRun: async () => undefined,
}));
vi.mock('./cloudStartPreflight', () => ({
  cloudStartGuards: (input: { effectivePayload?: string }) => (h.cloudPayloads.push(input.effectivePayload), {
    checkCloudStart: async () => ({ reason: 'test_stop' }),
    refuseCloudStart: async () => ({ cloudStartRefused: 'test_stop' }),
  }),
}));
// A host-bound run that falls back to the cloud is kicked off here: the payload it carries is recorded.
vi.mock('./cloudExecutorKickoff', () => ({
  kickoffCloudExecutor: (input: { effectivePayload?: string }) => { h.kickoffPayloads.push(input.effectivePayload); },
}));
// `tenant_model:` refs this file configures expand to their base model and directives; every other ref is not a tenant model.
vi.mock('../llm/tenantModelService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../llm/tenantModelService')>()),
  resolveTenantModel: async (_env: unknown, _db: unknown, _tenantId: number, ref: string | undefined) => {
    const t = ref ? h.tenantModels.get(ref) : undefined;
    return t ? { id: 't', slug: ref!.slice('tenant_model:'.length), name: 'T', baseModel: t.baseModel, directives: t.directives, params: {} } : null;
  },
}));
// The model each PRD draft was asked to run on (`ensureTaskPrd`'s ninth argument).
vi.mock('./cloudAgent/prd', () => ({
  ensureTaskPrd: async (...a: unknown[]) => { h.prdModels.push(a[8] as string | undefined); return '# PRD'; },
}));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: async () => undefined }));
vi.mock('./cloudAgent/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudAgent/agent')>()),
  resolveCloudAgent: (...a: unknown[]) => resolveCloudAgent(...a),
  agentAllowsHostExecution: (s: string | undefined) => s !== 'cloud',
}));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: (...a: unknown[]) => reportCaughtError(...a),
  reportedFallback: (fallback: unknown) => () => fallback,
}));
vi.mock('../tenant/featureEntitlements', () => ({ tenantHasFeature: async () => false }));
vi.mock('../repos/resolveDefaultRepo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repos/resolveDefaultRepo')>();
  return { ...actual, resolveDefaultRepoForTask: async () => null };
});
vi.mock('../artifact/resolveArtifacts', () => ({ resolveArtifacts: async () => undefined }));
vi.mock('./executionEvents', () => ({ notifyExecutionSubscribers: () => undefined }));
vi.mock('./defaultCloudAgent', () => ({
  resolveDefaultCloudAgentRef: async () => ({ ref: null, reason: 'none' }),
  UNATTRIBUTED_RUN_MESSAGE: { none: 'unattributed' },
}));
vi.mock('./cloudRunLedger', () => ({ enforceCloudRunCap: async () => ({ allowed: true }) }));
vi.mock('./githubActionsDispatch', () => ({ dispatchGithubActionsRun: vi.fn() }));
vi.mock('../llm/projectEvermind', () => ({
  resolveProjectInferenceModel: (...a: unknown[]) => resolveProjectInferenceModel(...a),
}));

const { startDispatchedExecution } = await import('./dispatchCloudRun');

const taskRow = {
  id: 42, title: 'Add auth', description: 'Wire login', assignedAgentHostId: 7 as number | null,
  assignedAgentRef: 'agent-1', assignedUserId: null, priority: 'medium' as const, projectId: 2,
};
const execution = { id: 99, status: 'queued', toPlain: () => ({ id: 99, status: 'queued' }) };
const db = {
  select: () => ({ from: () => ({ where: () => Promise.resolve([{ id: 7 }]) }) }),
  update: () => ({ set: () => ({ where: () => Promise.resolve([]) }) }),
} as unknown as Db;

/** A relay that records the payload each host delivery carried; an offline host answers 503 (not delivered). */
function hostEnv(online = true) {
  const delivered: Array<Record<string, unknown>> = [];
  const env = {
    AGENT_HOST_RELAY: {
      idFromName: (n: string) => n,
      get: () => ({
        fetch: async (_url: string, init?: { body?: string }) => {
          const message = JSON.parse(init?.body ?? '{}') as { payload?: string };
          delivered.push(JSON.parse(message.payload ?? '{}') as Record<string, unknown>);
          return online ? new Response('ok', { status: 200 }) : new Response('offline', { status: 503 });
        },
      }),
    },
  } as never;
  return { env, delivered };
}

const agentWith = (baseModel: string | undefined, runtimeSupport = 'both') => ({
  ref: 'agent-1', label: 'Ada', engine: 'v2', active: true, runtimeSupport, runtimeSurface: 'durable', ...(baseModel ? { baseModel } : {}),
});
const modelOf = (payload: string | undefined) => (JSON.parse(payload ?? '{}') as { model?: string }).model;

beforeEach(() => {
  h.decided.length = 0; h.stampStrict = false; h.evermindHead = undefined; h.credentialsFail = false; h.qualifiedHeads.clear();
  h.toolless.clear(); h.gateLookups = 0; h.cloudPayloads.length = 0; h.kickoffPayloads.length = 0; h.tenantModels.clear();
  h.prdModels.length = 0;
  resolveCloudAgent.mockReset(); reportCaughtError.mockClear(); resolveProjectInferenceModel.mockClear();
  taskRow.assignedAgentHostId = 7;
});

describe('startDispatchedExecution: the strict-pin seam', () => {
  it('regression: a host-bound dispatch decides strictness over the agent\'s base model, and the host receives the decision', async () => {
    h.stampStrict = true;
    resolveCloudAgent.mockResolvedValue(agentWith('vendor/base-model'));
    const { env, delivered } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow, JSON.stringify({ cloudAgentRef: 'agent-1' }));
    // Decided AFTER the base model folded in: reversing the order hands the decision no model.
    expect(h.decided.map(modelOf)).toEqual(['vendor/base-model']);
    expect(delivered[0]).toMatchObject({ model: 'vendor/base-model', modelStrict: true });
  });

  it('regression: the project Evermind head folds in BEFORE the decision, and a head that cannot be pinned is dropped', async () => {
    // The coding gate qualified it, but it cannot call tools: the decision does not pin it.
    h.evermindHead = 'evermind/head-1';
    h.qualifiedHeads.add('evermind/head-1');
    h.toolless.add('evermind/head-1');
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow, JSON.stringify({ cloudAgentRef: 'agent-1' }));
    // The decision sees the head: deciding before the fold would hand it no model.
    expect(h.decided.map(modelOf)).toEqual(['evermind/head-1']);
    // As the cloud drops it, the host receives no model (it routes its own default) and no stamp.
    expect(delivered[0]).not.toHaveProperty('model');
    expect(delivered[0]).not.toHaveProperty('modelStrict');
  });

  it('regression: a project Evermind head the coding gate has not qualified never folds in, so the host receives no model', async () => {
    h.evermindHead = 'evermind/head-1';
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow, JSON.stringify({ cloudAgentRef: 'agent-1' }));
    expect(h.decided.map(modelOf)).toEqual([undefined]);
    expect(delivered[0]).not.toHaveProperty('model');
    expect(delivered[0]).not.toHaveProperty('modelStrict');
  });

  it('regression: a project Evermind head the coding gate qualified is strict on-prem, as the cloud hard-pins it', async () => {
    h.evermindHead = 'evermind/head-1';
    h.qualifiedHeads.add('evermind/head-1');
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow, JSON.stringify({ cloudAgentRef: 'agent-1' }));
    expect(h.decided.map(modelOf)).toEqual(['evermind/head-1']);
    expect(delivered[0]).toMatchObject({ model: 'evermind/head-1', modelStrict: true });
  });

  it('regression: the decision takes the project head\'s coding-gate answer from the dispatch, with no second gate lookup (N3)', async () => {
    h.evermindHead = 'evermind/head-1';
    h.qualifiedHeads.add('evermind/head-1');
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow, JSON.stringify({ cloudAgentRef: 'agent-1' }));
    expect(resolveProjectInferenceModel).toHaveBeenCalledTimes(1);
    expect(h.gateLookups).toBe(0);
  });

  it('a caller-pinned Evermind model that is not the project head is still asked of the coding gate', async () => {
    h.qualifiedHeads.add('evermind/other-2');
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow,
      JSON.stringify({ cloudAgentRef: 'agent-1', model: 'evermind/other-2' }));
    expect(h.gateLookups).toBe(1);
    expect(delivered[0]).toMatchObject({ model: 'evermind/other-2', modelStrict: true });
  });

  it('regression: a host-bound run whose host is offline falls back to the cloud with the UNDECIDED payload (B1)', async () => {
    // A tenant model on an unqualified Evermind head: the host delivery drops the ref and stamps its directives in its place.
    h.tenantModels.set('tenant_model:ever', { baseModel: 'evermind/head-1', directives: 'Answer in French.' });
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv(false);
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow,
      JSON.stringify({ cloudAgentRef: 'agent-1', model: 'tenant_model:ever' }));
    expect(delivered[0]).not.toHaveProperty('model');
    expect(delivered[0]?.directives).toBe('Answer in French.');
    // The cloud keeps the ref (cloudRunHost expands it and applies its directives itself) and carries no stamped decision.
    expect(h.kickoffPayloads).toHaveLength(1);
    for (const payload of [...h.cloudPayloads, ...h.kickoffPayloads]) {
      const cloud = JSON.parse(payload ?? '{}') as Record<string, unknown>;
      expect(cloud.model).toBe('tenant_model:ever');
      expect(cloud).not.toHaveProperty('directives');
      expect(cloud).not.toHaveProperty('modelStrict');
    }
  });

  it.each([true, false])('regression: the PRD is drafted on the run\'s own model, not the host decision that dropped its ref (host online: %s)', async (online) => {
    // The host delivery drops this ref (its base is an unqualified Evermind head); the cloud-side draft still runs on it.
    h.tenantModels.set('tenant_model:ever', { baseModel: 'evermind/head-1', directives: 'Answer in French.' });
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv(online);
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow,
      JSON.stringify({ cloudAgentRef: 'agent-1', model: 'tenant_model:ever' }));
    expect(delivered[0]).not.toHaveProperty('model');
    // Drafted once (before delivery, never again on the fallback), on the ref.
    expect(h.prdModels).toEqual(['tenant_model:ever']);
  });

  it('regression: a cloud-bound dispatch makes no strict-pin lookup', async () => {
    taskRow.assignedAgentHostId = null;
    resolveCloudAgent.mockResolvedValue(agentWith(undefined, 'cloud'));
    const { env, delivered } = hostEnv();
    // The cloud start is stubbed to refuse (see the mocks), so the dispatch returns that refusal and nothing throws.
    const result = await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow, JSON.stringify({ cloudAgentRef: 'agent-1', model: 'vendor/pinned' }));
    expect(result).toEqual({ cloudStartRefused: 'test_stop' });
    expect(resolveProjectInferenceModel).toHaveBeenCalled();
    expect(h.decided).toEqual([]);
    expect(delivered).toEqual([]);
  });

  it('regression: a failed input lookup is reported and the host receives a soft payload, a caller\'s strict stamp dropped', async () => {
    h.credentialsFail = true;
    resolveCloudAgent.mockResolvedValue(agentWith(undefined));
    const { env, delivered } = hostEnv();
    await startDispatchedExecution(env, db, {} as never, vi.fn(), 1, execution, taskRow,
      JSON.stringify({ cloudAgentRef: 'agent-1', model: 'vendor/pinned', modelStrict: true }));
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'strictPinnedPayload' }));
    expect(delivered[0]?.model).toBe('vendor/pinned');
    expect(delivered[0]).not.toHaveProperty('modelStrict');
  });
});

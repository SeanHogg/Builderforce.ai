/**
 * The cloud scorer persists the trace + efficiency report the run's terminal tick DELIVERED (`run_model_outcomes.trace` /
 * `.efficiency`, through the client door's ONE `parseRunOutcomeEvidence`), on the insert and on a re-score that carries them; a score with
 * no evidence (a late PR merge, a crash path) neither writes nor clears them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_EFFICIENCY_ENTRIES, MAX_TRACE_SPANS, parseRunOutcomeEvidence } from '@builderforce/learned-routing';

const mocks = vi.hoisted(() => ({
  inserted: [] as Array<Record<string, unknown>>,
  updated: [] as Array<Record<string, unknown>>,
  conflict: false,
}));

/** A chainable query stub: every builder method returns the chain; awaiting it yields the rows for the table `from` named. */
function queryChain(rowsFor: (table: unknown) => unknown[]) {
  const make = (table?: unknown): unknown => new Proxy(function () { /* callable target */ }, {
    get(_target, prop) {
      if (prop === 'then') {
        const rows = rowsFor(table);
        return (resolve: (value: unknown) => void, reject: (error: unknown) => void) => Promise.resolve(rows).then(resolve, reject);
      }
      if (prop === 'from') return (next: unknown) => make(next);
      return () => make(table);
    },
  });
  return make();
}

vi.mock('../shared/runTelemetryDatabase', () => ({
  runTelemetryDatabase: () => ({
    select: () => queryChain(() => [{}]),
    update: () => ({ set: (values: Record<string, unknown>) => { mocks.updated.push(values); return queryChain(() => []); } }),
    insert: () => ({
      values: (row: Record<string, unknown>) => {
        mocks.inserted.push(row);
        return { onConflictDoNothing: () => ({ returning: async () => (mocks.conflict ? [] : [{ id: mocks.inserted.length }]) }) };
      },
    }),
  }),
}));
vi.mock('../llm/usageLedger', () => ({
  resolveUsageDatabase: () => ({ select: () => queryChain(() => [{ model: 'vendor/model', n: 3, cost: 0 }]) }),
  usageDatabaseOf: (db: unknown) => db,
  usageRequestCount: () => 3,
}));
vi.mock('../llm/routingTable', () => ({ applyOutcomeToRoutingTable: vi.fn(async () => undefined) }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: async () => ({ effectivePlan: 'pro' }) }));
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  bumpOutcomesVersion: vi.fn(async () => undefined),
}));

const { scoreRunOutcome } = await import('./scoreRunOutcome');
const { executions, tasks } = await import('../../infrastructure/database/schema');

const coreDb = {
  select: () => queryChain((table) => {
    if (table === executions) return [{ status: 'completed', taskId: 1, tenantId: 7, cloudAgentRef: null, result: '', errorMessage: null }];
    if (table === tasks) return [{ projectId: 2, actionType: 'other', title: 't', description: 'd' }];
    return [{}];
  }),
};

const trace = { spans: [{ stage: 'kernel', op: 'model_request', ms: 40, startedAt: 0, step: 0, model: true as const }], steps: 1, turns: 1, calls: 0, invocations: 2 };
const efficiency = { findings: [], measured: ['efficiency.cardinality-exceeded'], unmeasured: [] };

beforeEach(() => {
  mocks.inserted.length = 0;
  mocks.updated.length = 0;
  mocks.conflict = false;
});

describe('the cloud scorer — the run\'s delivered trace and efficiency report', () => {
  it('stores both on the outcome row it inserts', async () => {
    await scoreRunOutcome({} as never, coreDb as never, { executionId: 11, evidence: { trace, efficiency } });
    expect(mocks.inserted[0]).toMatchObject({ executionId: 11, trace, efficiency });
  });

  it('a re-score that carries them records them', async () => {
    mocks.conflict = true;
    await scoreRunOutcome({} as never, coreDb as never, { executionId: 11, evidence: { trace, efficiency } });
    expect(mocks.updated[0]).toMatchObject({ trace, efficiency });
  });

  it('regression: the cloud evidence passes the client door\'s ONE parse and bound before it is stored', async () => {
    const overlong = { spans: Array.from({ length: MAX_TRACE_SPANS + 2 }, (_, step) => ({ stage: 'kernel', ms: 1, startedAt: 0, step })) };
    const tooManyMeasured = { findings: [], measured: Array.from({ length: MAX_EFFICIENCY_ENTRIES + 5 }, () => 'efficiency.cardinality-exceeded'), unmeasured: [] };
    await scoreRunOutcome({} as never, coreDb as never, { executionId: 11, evidence: { trace: overlong, efficiency: tooManyMeasured } });
    const row = mocks.inserted[0] as { trace: { spans: unknown[]; spansDropped?: number }; efficiency: { measured: unknown[] } };
    expect(row.trace.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(row.trace.spansDropped).toBe(2);
    expect(row.efficiency.measured).toHaveLength(MAX_EFFICIENCY_ENTRIES);
    expect(row).toMatchObject({ trace: parseRunOutcomeEvidence({ trace: overlong }).trace });
  });

  it('regression: a malformed cloud trace is dropped, never stored as it came', async () => {
    await scoreRunOutcome({} as never, coreDb as never, { executionId: 11, evidence: { trace: { spans: 'nope' } as never, efficiency } });
    // Not written at all (the nullable column stays NULL): only the field that holds is stored.
    expect(mocks.inserted[0]).not.toHaveProperty('trace');
    expect(mocks.inserted[0]).toMatchObject({ efficiency });
  });

  it('regression: a score with no evidence neither writes nor clears the two columns', async () => {
    await scoreRunOutcome({} as never, coreDb as never, { executionId: 11 });
    expect(mocks.inserted[0]).not.toHaveProperty('trace');
    expect(mocks.inserted[0]).not.toHaveProperty('efficiency');
    mocks.conflict = true;
    await scoreRunOutcome({} as never, coreDb as never, { executionId: 11 });
    expect(mocks.updated[0]).not.toHaveProperty('trace');
    expect(mocks.updated[0]).not.toHaveProperty('efficiency');
  });
});

/**
 * A client run's efficiency evidence (its own workflow trace and the efficiency report its settle computed) survives the shared
 * contract (`parseRunOutcomeRequest`) and the use case (`acceptClientRunOutcome`) unchanged, and is bounded on the way in.
 * `recordClientRunOutcome` writes it (through `runOutcomeTelemetryColumns`, tested in `runOutcomeTelemetryColumns.evidence.test.ts`);
 * it is mocked here.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_TRACE_SPANS, parseRunOutcomeRequest } from '@builderforce/learned-routing';

const mocks = vi.hoisted(() => ({
  recordClientRunOutcome: vi.fn(async () => undefined),
  projectInTenantCached: vi.fn(async () => true),
  taskInTenant: vi.fn(async () => true),
}));

vi.mock('./recordClientRunOutcome', () => ({ recordClientRunOutcome: mocks.recordClientRunOutcome }));
vi.mock('../project/projectOwnership', () => ({ projectInTenantCached: mocks.projectInTenantCached }));
vi.mock('../../infrastructure/database/tenantScope', () => ({ taskInTenant: mocks.taskInTenant }));

const { acceptClientRunOutcome } = await import('./acceptClientRunOutcome');

const span = { stage: 'kernel', op: 'model_request', ms: 12, startedAt: 0, step: 0, model: true };
const trace = { spans: [span, { stage: 'settle', op: 'store_save', ms: 2, startedAt: 20, step: 0 }], steps: 1, turns: 1, calls: 0, invocations: 1 };
const efficiency = {
  findings: [{
    ruleId: 'efficiency.cardinality-exceeded', location: 'finish', severity: 'error', confidence: 'measured',
    params: { scope: 'step', observed: 2, allowed: 1 },
    identity: { id: 'efficiency.cardinality-exceeded:finish', anchor: 'finish', anchorKind: 'group', members: ['finish'] },
  }],
  measured: ['efficiency.cardinality-exceeded', 'efficiency.undeclared-operation'],
  unmeasured: [{ ruleId: 'efficiency.sink-write-amplification', reason: 'telemetry-writes-absent' }],
};

/** The contract's normalized outcome for a body that carries the required fields. */
function normalized(body: Record<string, unknown>) {
  const parsed = parseRunOutcomeRequest(body);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.outcome;
}

/** What the use case handed the recorder. */
const recorded = () => (mocks.recordClientRunOutcome.mock.calls[0] as unknown as [unknown, unknown, number, Record<string, unknown>])[3];

beforeEach(() => mocks.recordClientRunOutcome.mockClear());

describe('acceptClientRunOutcome — efficiency evidence', () => {
  it('keeps the trace and the efficiency report a client sent', async () => {
    const outcome = normalized({ clientRunId: 'vsix:run-1', model: 'm', entryPoint: 'vsix', steps: 1, trace, efficiency });
    await acceptClientRunOutcome({} as never, {} as never, 7, outcome);
    expect(recorded()).toMatchObject({ clientRunId: 'vsix:run-1', trace, efficiency });
  });

  it('bounds a trace past the span cap and counts what it cut as dropped', async () => {
    const spans = Array.from({ length: MAX_TRACE_SPANS + 2 }, () => span);
    const outcome = normalized({ clientRunId: 'vsix:run-2', model: 'm', trace: { spans } });
    await acceptClientRunOutcome({} as never, {} as never, 7, outcome);
    const kept = recorded().trace as { spans: unknown[]; spansDropped?: number };
    expect(kept.spans).toHaveLength(MAX_TRACE_SPANS);
    expect(kept.spansDropped).toBe(2);
  });

  it('drops malformed evidence without refusing the report', async () => {
    const outcome = normalized({ clientRunId: 'vsix:run-3', model: 'm', toolCalls: 2, trace: 'x', efficiency: { findings: 'x' } });
    await acceptClientRunOutcome({} as never, {} as never, 7, outcome);
    expect(recorded()).not.toHaveProperty('trace');
    expect(recorded()).not.toHaveProperty('efficiency');
    expect(recorded()).toMatchObject({ toolCalls: 2 });
  });

  it('regression: a body without evidence reaches the recorder without the fields', async () => {
    const outcome = normalized({ clientRunId: 'ide-1', model: 'm', steps: 3 });
    await acceptClientRunOutcome({} as never, {} as never, 7, outcome);
    expect(recorded()).not.toHaveProperty('trace');
    expect(recorded()).not.toHaveProperty('efficiency');
  });
});

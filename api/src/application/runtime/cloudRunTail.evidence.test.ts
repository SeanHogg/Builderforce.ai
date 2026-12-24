/**
 * The cloud's TERMINAL result carries the run's own trace and the efficiency report over it (`CloudLoopResult.evidence`), beside
 * the tally, so the outcome scorer stores the trace the run delivered instead of rebuilding it from its span rows. The object is
 * the one the run's settle computed (`RunOutcome.evidence`), never recomputed. A steered stop keeps it; a run that measured no
 * spans, and a run that goes on, carry none.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { freshTally, runEvidenceOf, RUN_CANCELLED_REASON, type RunState } from '@builderforce/agent-run';

const h = vi.hoisted(() => ({
  finalize: vi.fn(async () => ({ ok: true, output: 'landed' })),
  release: vi.fn(async () => undefined),
  revoke: vi.fn(async () => undefined),
  commit: vi.fn(async () => true),
  verify: vi.fn(),
  workerCancel: vi.fn(async () => undefined),
  sender: vi.fn(async (..._a: unknown[]) => null as string | null),
  toolEvent: vi.fn(async () => undefined),
}));
vi.mock('./executionSteering', () => ({ lastPersonSteerSender: h.sender }));
vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: () => ({ cancel: h.workerCancel }) }));
vi.mock('./cloudFinalize', () => ({ finalizeCloudRun: h.finalize }));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: h.toolEvent }));
vi.mock('../coordination/leaseService', () => ({ releaseAllForExecution: h.release }));
vi.mock('../agentIdentity/agentRunIdentity', () => ({ revokeRunPrincipal: h.revoke }));
vi.mock('./cloudAgent/runEndMemory', () => ({ commitRunMemory: h.commit, recordRunVerifyEvents: h.verify }));

import { settleCloudRun } from './cloudRunTail';

const spans = [
  { stage: 'start', ms: 2, startedAt: 0, step: 0 },
  { stage: 'kernel', op: 'model_request', ms: 40, startedAt: 2, step: 0, model: true as const },
];
const measured = (): RunState => ({
  messages: [{ role: 'assistant', content: 'done' }], step: 1, writtenPaths: ['src/a.ts'],
  finish: { ciVerified: true, reviewVerdictRecorded: true },
  telemetry: { ...freshTally(), turns: 1 }, spans: spans.map((s) => ({ ...s })), invocations: 2,
} as unknown as RunState);
/** What the run's terminal settle attached to its outcome. */
const settledEvidence = (state: RunState) => runEvidenceOf(state)!;

function host(opts: Record<string, unknown> = {}) {
  return {
    env: {}, db: {}, taskRow: { id: 5, title: 'T', description: null },
    refs: { tenantId: 1, projectId: 2, taskId: 5, executionId: 9, agentLabel: 'Ada' },
    repoCtx: null, repoMiss: '', routing: {}, writtenPaths: new Set<string>(), writtenHashes: new Map<string, string>(),
    cost: { snapshot: () => ({}) }, cancel: { cancelled: () => false }, opts,
  } as never;
}
const model = { flushFailure: async () => undefined } as never;

beforeEach(() => vi.clearAllMocks());

describe('settleCloudRun — the terminal result delivers the settle\'s own trace', () => {
  it('a finished run carries its own spans and counts, and run-delta\'s report over them', async () => {
    const state = measured();
    const evidence = settledEvidence(state);
    const result = await settleCloudRun(host(), { kind: 'finished', output: 'done', state, evidence }, {}, model);
    expect(result.evidence?.trace).toMatchObject({ spans, steps: 1, turns: 1, invocations: 2 });
    expect(result.evidence?.efficiency).toEqual(expect.objectContaining({ findings: expect.any(Array), measured: expect.any(Array), unmeasured: expect.any(Array) }));
  });

  it('regression: the cloud delivers the settle\'s evidence as computed, never a recomputation from the state', async () => {
    const state = measured();
    const evidence = settledEvidence(state);
    // The state moves on after the settle (the tail lands the run): the delivered trace is still the settle's.
    state.spans!.push({ stage: 'route', ms: 1, startedAt: 99, step: 1 });
    const result = await settleCloudRun(host(), { kind: 'finished', output: 'done', state, evidence }, {}, model);
    expect(result.evidence).toBe(evidence);
    expect(result.evidence).toEqual(settledEvidence(measured()));
  });

  it('regression: a steered stop (cancelled) keeps the settle\'s trace for the runner\'s cleanup', async () => {
    const state = measured();
    const evidence = settledEvidence(state);
    const result = await settleCloudRun(host({ suppressFinalize: true }), { kind: 'failed', reason: RUN_CANCELLED_REASON, state, evidence }, {}, model);
    expect(result.cancelled).toBe(true);
    expect(result.evidence).toBe(evidence);
    // The cancel carried the tally; the result does not carry it a second time.
    expect(result).not.toHaveProperty('telemetry');
  });

  it('regression: a run that measured no spans, and a durable tick that yielded, carry no evidence', async () => {
    const unmeasured = { ...measured(), spans: undefined } as unknown as RunState;
    expect(await settleCloudRun(host(), { kind: 'finished', output: 'done', state: unmeasured }, {}, model)).not.toHaveProperty('evidence');
    expect(await settleCloudRun(host({ deferFinalize: true }), { kind: 'yielded', state: measured() }, {}, model)).not.toHaveProperty('evidence');
  });
});

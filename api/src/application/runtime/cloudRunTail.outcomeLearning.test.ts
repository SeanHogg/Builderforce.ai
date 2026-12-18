/**
 * MEM-07 at the cloud run tail: once a run is durably finalized, its completion is handed to
 * the outcome-learning seam (which also queues the failures it remediated, MEM-08) — and only
 * a finalized, uncancelled one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunState } from '@builderforce/agent-run';

const h = vi.hoisted(() => ({
  finalize: vi.fn(async () => ({ ok: true, output: 'landed', noChanges: false, prOpened: true })),
  learn: vi.fn(async (..._a: unknown[]) => ({ learned: true, key: 'run-outcome:verified:cloud:task:5' })),
  sender: vi.fn(async () => null),
}));
vi.mock('./executionSteering', () => ({ lastPersonSteerSender: h.sender }));
vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: () => ({ cancel: vi.fn(async () => undefined) }) }));
vi.mock('./cloudFinalize', () => ({ finalizeCloudRun: h.finalize }));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: vi.fn(async () => undefined) }));
vi.mock('../coordination/leaseService', () => ({ releaseAllForExecution: vi.fn(async () => undefined) }));
vi.mock('../agentIdentity/agentRunIdentity', () => ({ revokeRunPrincipal: vi.fn(async () => undefined) }));
vi.mock('./cloudAgent/runEndMemory', () => ({ commitRunMemory: vi.fn(async () => true), recordRunVerifyEvents: vi.fn() }));
vi.mock('../runOutcomes/outcomeLearningSeams', () => ({ learnLandedCloudRun: h.learn, outcomeLearningSeamDeps: () => ({}) }));

import { settleCloudRun } from './cloudRunTail';

const summary = 'Moved the invoice retries onto the shared backoff helper.';
const state = (ciVerified: boolean) => ({ messages: [], step: 3, writtenPaths: ['src/a.ts'], finish: { ciVerified } }) as unknown as RunState;
const host = () => ({
  env: {}, db: {}, taskRow: { id: 5, title: 'Fix the invoice retry', description: null },
  refs: { tenantId: 1, projectId: 2, taskId: 5, executionId: 9, agentLabel: 'Ada' },
  repoCtx: null, repoMiss: '', routing: {}, writtenPaths: new Set<string>(), writtenHashes: new Map<string, string>(),
  cost: { snapshot: () => ({}) }, cancel: { cancelled: () => false }, opts: {},
}) as never;
const model = { flushFailure: async () => undefined } as never;

beforeEach(() => vi.clearAllMocks());

describe('cloud run tail → outcome learning', () => {
  it('regression: a finalized run hands its landed completion — task, execution, CI verdict, PR — to the seam', async () => {
    await settleCloudRun(host(), { kind: 'finished', output: summary, state: state(true) }, {}, model);
    expect(h.learn).toHaveBeenCalledTimes(1);
    expect(h.learn.mock.calls[0]![1]).toMatchObject({
      tenantId: 1, projectId: 2, taskId: 5, taskTitle: 'Fix the invoice retry', executionId: 9, summary, ciVerified: true, prOpened: true,
    });
  });

  it('regression: a run whose finalize failed, or a cancelled run, learns nothing', async () => {
    h.finalize.mockResolvedValueOnce({ ok: false, output: 'pr failed', noChanges: false, prOpened: false });
    await settleCloudRun(host(), { kind: 'finished', output: summary, state: state(true) }, {}, model);
    await settleCloudRun(host(), { kind: 'failed', reason: 'cancelled', state: state(true) }, {}, model);
    expect(h.learn).not.toHaveBeenCalled();
  });
});

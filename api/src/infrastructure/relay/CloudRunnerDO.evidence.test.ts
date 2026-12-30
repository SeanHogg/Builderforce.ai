import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * regression: CloudRunnerDO hands the terminal tick's OWN evidence (its trace + efficiency report) to the outcome scorer, on a
 * finished tick and on a steered stop alike, so the cloud row carries the trace the run settled with. A tick that threw before it
 * settled has no evidence, and the scorer is called without one (unmeasured, never a zero).
 */

const h = vi.hoisted(() => ({
  loopResult: null as Record<string, unknown> | null,
  throwInTick: null as Error | null,
}));

vi.mock('../database/connection', () => ({
  buildDatabase: () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ status: 'running' }] }) }) }),
    update: () => ({ set: () => ({ where: () => Object.assign(Promise.resolve([]), { returning: async () => [] }) }) }),
  }),
}));
vi.mock('../../buildRuntimeService', () => ({
  buildRuntimeService: () => ({
    update: vi.fn(async () => ({})),
    postLifecycleMilestoneById: vi.fn(async () => {}),
  }),
}));
vi.mock('../../application/runtime/cloudAgentEngine', () => ({ resolveAgentEngine: vi.fn(() => ({
    id: 'builderforce-v3',
    run: vi.fn(async () => { if (h.throwInTick) throw h.throwInTick; return h.loopResult; }),
  })) }));
vi.mock('../../application/runtime/cloudPrepare', () => ({
  prepareCloudRun: vi.fn(),
  markCloudExecutionRunning: vi.fn(async () => {}),
}));
vi.mock('../../application/runtime/cloudLimbic', () => ({
  initialCloudLimbicState: vi.fn(() => ({})),
  evolveCloudLimbicState: vi.fn((s: unknown) => s),
  recordLimbicState: vi.fn(async () => {}),
}));
vi.mock('../../application/runtime/cloudChildRuns', () => ({
  parseCloudChild: () => null,
  childBrief: () => ({}),
  settleCloudChildLineage: vi.fn(async () => {}),
}));
vi.mock('../../application/artifact/capabilityContext', () => ({ loadPersonaSetpoints: vi.fn(async () => ({})) }));
vi.mock('../../application/runtime/scoreRunOutcome', () => ({ scoreRunOutcome: vi.fn(async () => {}) }));
vi.mock('../../application/runtime/lateSteerFollowUp', () => ({ settleLateSteersSafely: vi.fn(async () => ({ kind: 'none' })) }));
vi.mock('../../application/runtime/cloudDispatch', () => ({
  parseModel: () => undefined,
  parseRoutingBias: () => null,
  parseArcStage: () => null,
  parsePolicyGates: () => null,
  parseReviewRole: () => null,
  parseLaneKey: () => null,
  parseOriginatingChatId: () => null,
  parseExecutor: () => undefined,
}));
vi.mock('../../application/runtime/sandbox/runSandboxHost', () => ({
  ACTIONS_RUNNER_WAIT_MS: 20 * 60_000,
  RunSandboxHost: class {
    async prepare() { return undefined; }
    forTick() { return undefined; }
    async awaitingRunner() { return false; }
    async handleRunnerPoll() { return { idle: true }; }
    handleRunnerResult() { return false; }
    async park() {}
    reopen() {}
    async close() {}
  },
}));
vi.mock('../../application/runtime/githubActionsDispatch', () => ({ dispatchGithubActionsRun: vi.fn(async () => ({ ok: true })) }));
vi.mock('@seanhogg/builderforce-memory-engine/limbic', () => ({ buildLimbicBlock: () => '' }));

import { CloudRunnerDO } from './CloudRunnerDO';
import { scoreRunOutcome } from '../../application/runtime/scoreRunOutcome';

const EXEC_ID = 93;
const EVIDENCE = {
  trace: { spans: [{ stage: 'kernel', ms: 4, startedAt: 0, step: 0 }], steps: 1, invocations: 1 },
  efficiency: { findings: [], measured: ['efficiency.cardinality-exceeded'], unmeasured: [] },
};

function makeDo() {
  const storage = new Map<string, unknown>();
  const state = {
    storage: {
      get: async (k: string) => storage.get(k),
      put: async (k: string, v: unknown) => { storage.set(k, v); },
      delete: async (k: string) => storage.delete(k),
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
  };
  return { runner: new CloudRunnerDO(state as never, {} as never), storage };
}

const loopCursor = () => ({
  stage: 'loop', executionId: EXEC_ID, tenantId: 1, projectId: 2, taskId: 7,
  taskTitle: 'ticket', taskDescription: null, agentLabel: 'Dev Agent', limbic: false,
});

const scored = () => vi.mocked(scoreRunOutcome).mock.calls.map((call) => call[2]);

beforeEach(() => {
  vi.mocked(scoreRunOutcome).mockClear();
  h.throwInTick = null;
  h.loopResult = null;
});

describe('regression: CloudRunnerDO delivers the terminal tick\'s evidence to the outcome scorer', () => {
  it('a finished tick scores the run with its own evidence', async () => {
    const { runner, storage } = makeDo();
    storage.set('cursor', loopCursor());
    h.loopResult = { ok: true, output: 'done', cancelled: false, finished: true, evidence: EVIDENCE };
    await runner.alarm();
    expect(scored()).toEqual([{ executionId: EXEC_ID, evidence: EVIDENCE }]);
  });

  it('a steered-stop tick scores the run with the evidence it settled with', async () => {
    const { runner, storage } = makeDo();
    storage.set('cursor', loopCursor());
    h.loopResult = { ok: true, output: 'stopped', cancelled: true, finished: true, evidence: EVIDENCE };
    await runner.alarm();
    expect(scored()).toEqual([{ executionId: EXEC_ID, evidence: EVIDENCE }]);
  });

  it('a tick that threw before it settled scores the run with no evidence (unmeasured)', async () => {
    const { runner, storage } = makeDo();
    storage.set('cursor', loopCursor());
    h.throwInTick = new Error('model exploded');
    await runner.alarm();
    expect(scored()).toEqual([{ executionId: EXEC_ID }]);
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { maybeAutoRunOnLaneEntry } from './laneEntryTrigger';
import { enforceLaneRequirements } from './laneRequirementGate';
import { evaluateTaskAutoRun } from './evaluateAutoRun';
import { dispatchCloudRunForTask } from '../runtime/dispatchCloudRun';
import { recordCloudToolEvent } from '../runtime/cloudAgentEngine';
import { recordAutoRunSkip } from '../runtime/autoRunSkipLedger';
import { admissionOutcome, preAdmitRun } from '../runtime/dispatchAdmission';
import { AUTO_RUN_DISPATCHED_TOOL, AUTO_RUN_ERROR_TOOL } from '../runtime/autoRunSkipReader';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { RuntimeService } from '../runtime/RuntimeService';

/**
 * The middle link of the human override: trigger → requirement gate.
 *
 * `force` exists so a manager's "Dispatch reviewers" click can ask a role on a ticket
 * whose failure breaker has tripped — the case the button exists for and the one where it
 * used to do nothing. It must reach the GATE (which dispatches the roles) and must NOT be
 * invented by an autonomous lane entry, because the breaker is what stops autonomy
 * re-asking a failing ticket forever. Both directions are asserted; a pass-through this
 * thin is exactly what a refactor drops silently.
 */

vi.mock('./laneRequirementGate', () => ({ enforceLaneRequirements: vi.fn() }));
vi.mock('./evaluateAutoRun', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./evaluateAutoRun')>()),
  evaluateTaskAutoRun: vi.fn(),
}));
vi.mock('../audit/ticketAuditService', () => ({ TicketAuditService: class {} }));
vi.mock('../runtime/cloudAgentEngine', () => ({ recordCloudToolEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../runtime/dispatchCloudRun', () => ({ dispatchCloudRunForTask: vi.fn() }));
vi.mock('../runtime/autoRunSkipLedger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../runtime/autoRunSkipLedger')>()),
  recordAutoRunSkip: vi.fn().mockResolvedValue(true),
}));

const mockGate = vi.mocked(enforceLaneRequirements);
const env = {} as Env;
const db = {} as Db;
const runtime = {} as RuntimeService;

const enter = (force?: boolean) => maybeAutoRunOnLaneEntry(env, db, runtime, {
  tenantId: 1, projectId: 11, taskId: 169, status: 'requirements', submittedBy: 'test',
  ...(force ? { force: true } : {}),
});

beforeEach(() => {
  mockGate.mockReset();
  mockGate.mockResolvedValue({ blocked: false, flagged: false, dispatchedReviewers: [], dispatchedProducers: [] });
  // The evaluator answering `no_agent` keeps the trigger from proceeding past the gate
  // into dispatch — the gate call itself is what this file is about.
  vi.mocked(evaluateTaskAutoRun).mockResolvedValue({
    status: 'requirements', assignedAgentRef: null, laneResolved: true, isTerminalLane: false,
    laneGate: 'auto', staffedAgentRefs: [], decision: { autoRun: false }, candidate: null,
    liveExecution: null, canRunNow: false, reason: 'no_agent', cooldownRemainingMs: 0,
    consecutiveFailures: 0, failureBreakerAt: 3, tenantTokens: null,
  } as never);
});

describe('maybeAutoRunOnLaneEntry — force reaches the requirement gate', () => {
  it('hands the override to the gate, which is what reaches the role dispatch', async () => {
    await enter(true);

    expect(mockGate).toHaveBeenCalledWith(env, db, runtime, expect.anything(), expect.objectContaining({
      taskId: 169, status: 'requirements', force: true,
    }));
  });

  it('leaves it unset for an autonomous lane entry', async () => {
    await enter();

    expect(mockGate).toHaveBeenCalledTimes(1);
    expect(mockGate.mock.calls[0]![4]).not.toHaveProperty('force');
  });
});

/**
 * AE-05: the lane trigger re-fires for a ticket whose first dispatch went out but whose
 * acknowledgement was lost (the evaluator read before the first run's row was visible). The
 * dispatcher's admission refuses the replay; the trigger must report it as not run and the
 * refusal must name the run that owns the ticket.
 */
describe('maybeAutoRunOnLaneEntry — replay after a lost acknowledgement', () => {
  const OWNER = { id: 321, status: 'running' };
  const created: number[] = [];
  const replayDb = {
    select: (fields: Record<string, unknown>) => {
      const rows = 'title' in fields ? [] : created.length ? [OWNER] : [];
      const chain: Record<string, unknown> = {};
      for (const m of ['from', 'where', 'orderBy', 'limit']) chain[m] = () => chain;
      chain.then = (resolve: (v: unknown) => unknown) => resolve(rows);
      return chain;
    },
  } as unknown as Db;
  const replay = () => maybeAutoRunOnLaneEntry(env, replayDb, runtime, {
    tenantId: 1, projectId: 11, taskId: 169, status: 'requirements', submittedBy: 'test',
  });

  beforeEach(() => {
    created.length = 0;
    vi.mocked(recordAutoRunSkip).mockClear();
    vi.mocked(recordCloudToolEvent).mockClear();
    vi.mocked(evaluateTaskAutoRun).mockResolvedValue({
      status: 'requirements', assignedAgentRef: 'agent-1', laneResolved: true, isTerminalLane: false,
      laneGate: 'auto', staffedAgentRefs: ['agent-1'], decision: { autoRun: true, agentRef: 'agent-1' }, candidate: null,
      liveExecution: null, canRunNow: true, reason: 'will_run', cooldownRemainingMs: 0,
      consecutiveFailures: 0, failureBreakerAt: 3, tenantTokens: null,
    } as never);
    // The real admission in front of a fake row insert.
    vi.mocked(dispatchCloudRunForTask).mockImplementation(async (e, d, _rt, _wu, params) => {
      const refusal = await preAdmitRun(e, d, { tenantId: params.tenantId, taskId: params.taskId, checkCap: false });
      if (refusal) {
        return admissionOutcome(e, d, refusal, {
          tenantId: params.tenantId, taskId: params.taskId, cloudAgentRef: 'agent-1', lane: 'requirements',
          submittedBy: params.submittedBy ?? 'test', force: false,
        });
      }
      created.push(OWNER.id);
      return { executionId: OWNER.id };
    });
  });

  it('refuses the replay without a second execution, naming the live run, and answers every replay the same', async () => {
    expect(await replay()).toBe(true);

    expect(await replay()).toBe(false);
    const ownerSkip = vi.mocked(recordAutoRunSkip).mock.calls.at(-1)?.[2];
    expect(ownerSkip).toMatchObject({ reason: 'already_running', stateDiscriminator: OWNER.id, detail: { executionId: OWNER.id } });
    expect(ownerSkip?.result).toContain(`execution ${OWNER.id}`);

    expect(await replay()).toBe(false);
    expect(vi.mocked(recordAutoRunSkip).mock.calls.at(-1)?.[2]).toEqual(ownerSkip);

    expect(created).toEqual([OWNER.id]);
    const dispatched = vi.mocked(recordCloudToolEvent).mock.calls.filter(([, ev]) => ev.toolName === AUTO_RUN_DISPATCHED_TOOL);
    expect(dispatched).toHaveLength(1);
  });
});

describe('maybeAutoRunOnLaneEntry — auto_run_error carries its class (AE-04)', () => {
  it('records errorClass on the error row', async () => {
    vi.mocked(recordCloudToolEvent).mockClear();
    vi.mocked(evaluateTaskAutoRun).mockRejectedValue(new Error('connection terminated unexpectedly'));

    expect(await enter()).toBe(false);

    expect(recordCloudToolEvent).toHaveBeenCalledWith(db, expect.objectContaining({
      toolName: AUTO_RUN_ERROR_TOOL,
      detail: expect.objectContaining({ errorClass: 'db_transient' }),
    }));
  });
});

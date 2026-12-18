/**
 * AE-02 — the SwimlaneCoordinator is the single writer of run state.
 *
 * 1. Structural: no production module outside the coordinator's store
 *    (DrizzleCoordinatorStore) writes `ticket_runs`, `swimlane_transitions` or
 *    `agent_dispatches`, through Drizzle or raw SQL.
 * 2. Behavioural: the writer paths that used to bypass the coordinator (park-age
 *    unpark, pull claim, mark-running) now go through its store port, guarded by
 *    the run manifest's transition table.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SwimlaneCoordinator, TicketRunNotFoundError, InvalidTicketTransitionError } from './SwimlaneCoordinator';
import type { CoordinatorStore, DispatchLite, TicketRunLite, TransitionRecord } from './coordinatorStore';
import { VALID_TICKET_TRANSITIONS, canTransitionTicket } from './transitions';
import { canTransitionRun, RUN_LIFECYCLE_TRANSITIONS, InvalidTicketTransitionError as DomainError } from '../../domain/execution/runManifest';

const API_SRC = join(__dirname, '..', '..');
const SOLE_WRITER = ['application', 'swimlane', 'DrizzleCoordinatorStore.ts'].join('/');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.d.ts') ? [full] : [];
  });
}

const DRIZZLE_WRITE = /\.(?:insert|update|delete)\(\s*(?:ticketRuns|swimlaneTransitions|agentDispatches)\s*\)/;
const SQL_WRITE = /\b(?:update|insert\s+into|delete\s+from)\s+(?:ticket_runs|swimlane_transitions|agent_dispatches)\b/i;

describe('run state has one writer', () => {
  it('only the coordinator store writes ticket_runs, swimlane_transitions and agent_dispatches', () => {
    const writers = sourceFiles(API_SRC)
      .filter((f) => {
        const text = readFileSync(f, 'utf8');
        return DRIZZLE_WRITE.test(text) || SQL_WRITE.test(text);
      })
      .map((f) => relative(API_SRC, f).split(sep).join('/'));
    expect(writers).toEqual([SOLE_WRITER]);
  });

  it('the swimlane transition names alias the run manifest table and error', () => {
    expect(VALID_TICKET_TRANSITIONS).toBe(RUN_LIFECYCLE_TRANSITIONS);
    expect(canTransitionTicket).toBe(canTransitionRun);
    expect(InvalidTicketTransitionError).toBe(DomainError);
  });
});

/** Records every port write; reads are seeded. Unused port methods fail loudly. */
function recordingStore(opts: {
  updateResult?: TicketRunLite | null;
  dispatch?: DispatchLite | null;
  claim?: DispatchLite | null;
  supportsClaim?: boolean;
} = {}) {
  const calls = {
    updateTicketRun: [] as Array<{ id: string; tenantId: number; patch: Record<string, unknown> }>,
    recordTransition: [] as TransitionRecord[],
    updateDispatch: [] as Array<{ id: string; patch: Record<string, unknown> }>,
    claim: [] as Array<[number, string, string]>,
  };
  const unused = (name: string) => () => { throw new Error(`unexpected store call: ${name}`); };
  const store: CoordinatorStore = {
    getBoard: unused('getBoard'),
    countActiveTickets: unused('countActiveTickets'),
    listLanes: unused('listLanes'),
    getLane: unused('getLane'),
    hasUnmetRequiredReviewers: unused('hasUnmetRequiredReviewers'),
    listAssignments: unused('listAssignments'),
    createTicketRun: unused('createTicketRun'),
    getTicketRun: unused('getTicketRun'),
    async updateTicketRun(id, tenantId, patch) {
      calls.updateTicketRun.push({ id, tenantId, patch });
      return opts.updateResult === undefined ? { ...parked, lifecycle: patch.lifecycle } : opts.updateResult;
    },
    async recordTransition(t) { calls.recordTransition.push(t); },
    insertDispatch: unused('insertDispatch'),
    async updateDispatch(id, patch) { calls.updateDispatch.push({ id, patch }); },
    async getDispatch() { return opts.dispatch ?? null; },
    listStageDispatches: unused('listStageDispatches'),
    maxStageSeq: unused('maxStageSeq'),
    ...(opts.supportsClaim === false ? {} : {
      async claimPendingDispatch(tenantId: number, runtime: string, token: string) {
        calls.claim.push([tenantId, runtime, token]);
        return opts.claim ?? null;
      },
    }),
  };
  return { store, calls };
}

const parked: TicketRunLite = {
  id: 'tr-1',
  tenantId: 7,
  boardId: 'b-1',
  taskId: 42,
  currentSwimlaneId: 'sl-1',
  lifecycle: 'awaiting_workflow',
  currentWorkflowId: 'wf-cur',
  awaitingWorkflowId: 'wf-1',
  stageHistory: JSON.stringify([{ swimlaneId: 'sl-1', workflowId: null, status: 'awaiting_workflow', at: '2026-01-01T00:00:00.000Z' }]),
  error: null,
};
const { lifecycle: _omit, ...parkedRow } = parked;

const dispatch: DispatchLite = {
  id: 'd-1', tenantId: 7, ticketRunId: 'tr-1', swimlaneId: 'sl-1', assignmentId: null, taskId: 42,
  agentId: null, stageSeq: 1, role: 'dev', runtime: 'browser', target: null, model: null, input: 'x',
  status: 'claimed', output: null, error: null, dependsOn: '[]', externalRef: 'tok', position: 0,
};

describe('SwimlaneCoordinator.expireParkedRun', () => {
  it('writes awaiting_workflow -> needs_attention through the store, compare-and-set on the park', async () => {
    const { store, calls } = recordingStore();
    const out = await new SwimlaneCoordinator(store).expireParkedRun(parkedRow, 'Park-age timeout: x');

    expect(out?.lifecycle).toBe('needs_attention');
    expect(calls.updateTicketRun).toHaveLength(1);
    const { id, tenantId, patch } = calls.updateTicketRun[0]!;
    expect({ id, tenantId }).toEqual({ id: 'tr-1', tenantId: 7 });
    expect(patch).toMatchObject({
      lifecycle: 'needs_attention',
      awaitingWorkflowId: null,
      expectedLifecycle: 'awaiting_workflow',
      error: 'Park-age timeout: x',
      currentSwimlaneId: 'sl-1',
    });
    const history = JSON.parse(String(patch.stageHistory)) as Array<{ status: string; workflowId: string | null }>;
    expect(history.map((h) => h.status)).toEqual(['awaiting_workflow', 'park_timeout']);
    expect(history[1]!.workflowId).toBe('wf-cur');

    expect(calls.recordTransition).toEqual([{
      tenantId: 7, ticketRunId: 'tr-1', fromSwimlaneId: 'sl-1', toSwimlaneId: 'sl-1',
      reason: 'failed', workflowStatus: null, detail: 'Park-age timeout: x',
    }]);
  });

  it('returns null and records no transition when a concurrent writer won the compare-and-set', async () => {
    const { store, calls } = recordingStore({ updateResult: null });
    await expect(new SwimlaneCoordinator(store).expireParkedRun(parkedRow, 'd')).resolves.toBeNull();
    expect(calls.updateTicketRun).toHaveLength(1);
    expect(calls.recordTransition).toHaveLength(0);
  });

  it('regression: an already-parsed (jsonb) stageHistory on the caller\'s run is not mutated by the appended entry', async () => {
    const { store, calls } = recordingStore();
    const parsedHistory = [{ swimlaneId: 'sl-1', workflowId: null, status: 'awaiting_workflow', at: '2026-01-01T00:00:00.000Z' }];
    await new SwimlaneCoordinator(store).expireParkedRun({ ...parkedRow, stageHistory: parsedHistory as never }, 'd');

    expect(parsedHistory).toHaveLength(1);
    const written = JSON.parse(String(calls.updateTicketRun[0]!.patch.stageHistory)) as Array<{ status: string }>;
    expect(written.map((h) => h.status)).toEqual(['awaiting_workflow', 'park_timeout']);
  });

  it('a store failure propagates instead of being swallowed', async () => {
    const { store } = recordingStore();
    store.updateTicketRun = async () => { throw new Error('db down'); };
    await expect(new SwimlaneCoordinator(store).expireParkedRun(parkedRow, 'd')).rejects.toThrow('db down');
  });
});

describe('SwimlaneCoordinator dispatch writers', () => {
  it('claimPullDispatch delegates the guarded claim to the store port', async () => {
    const { store, calls } = recordingStore({ claim: dispatch });
    await expect(new SwimlaneCoordinator(store).claimPullDispatch(7, 'browser', 'tok')).resolves.toBe(dispatch);
    expect(calls.claim).toEqual([[7, 'browser', 'tok']]);
  });

  it('claimPullDispatch returns null when nothing is claimable', async () => {
    const { store } = recordingStore({ claim: null });
    await expect(new SwimlaneCoordinator(store).claimPullDispatch(7, 'browser', 'tok')).resolves.toBeNull();
  });

  it('claimPullDispatch refuses loudly on a store without pull claims', async () => {
    const { store } = recordingStore({ supportsClaim: false });
    await expect(new SwimlaneCoordinator(store).claimPullDispatch(7, 'browser', 'tok')).rejects.toThrow(/claimPendingDispatch/);
  });

  it('markDispatchRunning writes status running for a dispatch the tenant owns', async () => {
    const { store, calls } = recordingStore({ dispatch });
    await new SwimlaneCoordinator(store).markDispatchRunning('d-1', 7);
    expect(calls.updateDispatch).toEqual([{ id: 'd-1', patch: { status: 'running' } }]);
  });

  it('markDispatchRunning throws TicketRunNotFoundError and writes nothing for an unknown dispatch', async () => {
    const { store, calls } = recordingStore({ dispatch: null });
    await expect(new SwimlaneCoordinator(store).markDispatchRunning('nope', 7)).rejects.toBeInstanceOf(TicketRunNotFoundError);
    expect(calls.updateDispatch).toHaveLength(0);
  });
});

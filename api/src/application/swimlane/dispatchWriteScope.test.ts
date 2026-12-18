/**
 * Round 7, M7: a write-scoped ticket's coordinator dispatch is never handed to an agent host
 * (relay push) or a browser worker (pull claim) — only the cloud run host enforces the scope.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: vi.fn(),
}));

import { reportCaughtError } from '../observability/caughtErrorReporter';
import {
  mustSkipCoordinator,
  UNREADABLE_WRITE_SCOPE_REFUSAL,
  WRITE_SCOPED_DISPATCH_REFUSAL,
  writeScopeHostRefusal,
} from './dispatchWriteScope';
import { AgentHostStageDispatcher, type AgentHostRelayNamespace } from './agentHostStageDispatcher';
import { SwimlaneCoordinator } from './SwimlaneCoordinator';
import type { CoordinatorStore, DispatchLite } from './coordinatorStore';
import type { Db } from '../../infrastructure/database/connection';

const PROPOSALS = '.builderforce/conversion/proposed/';

const dispatch: DispatchLite = {
  id: 'd-1', tenantId: 7, ticketRunId: 'tr-1', swimlaneId: 's', assignmentId: null, taskId: 42,
  agentId: null, stageSeq: 1, role: 'dev', runtime: 'browser', target: null, model: 'm', input: 'do it',
  status: 'claimed', output: null, error: null, dependsOn: '[]', externalRef: 'tok', position: 0,
};

/** A db whose ticket read answers `writePaths` (or throws `error`). */
const ticketDb = (writePaths: unknown, error?: Error): Db => ({
  select: () => ({ from: () => ({ where: async () => { if (error) throw error; return [{ writePaths }]; } }) }),
}) as unknown as Db;

const relay = () => {
  const fetch = vi.fn(async () => new Response('{}', { status: 200 }));
  const ns: AgentHostRelayNamespace = { idFromName: (n) => n, get: () => ({ fetch }) };
  return { ns, fetch };
};

beforeEach(() => { vi.mocked(reportCaughtError).mockClear(); });

describe('mustSkipCoordinator', () => {
  it('regression: a write-scoped ticket skips the coordinator; an unscoped one does not', () => {
    expect(mustSkipCoordinator([PROPOSALS])).toBe(true);
    expect(mustSkipCoordinator([])).toBe(true);
    expect(mustSkipCoordinator(null)).toBe(false);
  });
});

describe('writeScopeHostRefusal', () => {
  it('regression: refuses a write-scoped ticket\'s dispatch', async () => {
    await expect(writeScopeHostRefusal(ticketDb([PROPOSALS]))(dispatch)).resolves.toBe(WRITE_SCOPED_DISPATCH_REFUSAL);
  });

  it('lets an unscoped ticket\'s dispatch through', async () => {
    await expect(writeScopeHostRefusal(ticketDb(null))(dispatch)).resolves.toBeNull();
  });

  it('a dispatch with no ticket has no scope to read', async () => {
    await expect(writeScopeHostRefusal(ticketDb([PROPOSALS]))({ ...dispatch, taskId: null })).resolves.toBeNull();
  });

  it('regression: fails CLOSED — an unreadable scope is reported and refused, never treated as unscoped', async () => {
    await expect(writeScopeHostRefusal(ticketDb(null, new Error('db down')))(dispatch)).resolves.toBe(UNREADABLE_WRITE_SCOPE_REFUSAL);
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'writeScopeHostRefusal' }));
  });
});

describe('AgentHostStageDispatcher (push door)', () => {
  it('regression: a write-scoped dispatch is refused and never pushed over the relay', async () => {
    const { ns, fetch } = relay();
    const out = await new AgentHostStageDispatcher(ns, writeScopeHostRefusal(ticketDb([PROPOSALS]))).dispatch({ ...dispatch, runtime: 'remote' });
    expect(out).toEqual({ accepted: false, error: WRITE_SCOPED_DISPATCH_REFUSAL });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('an unscoped dispatch is pushed as before', async () => {
    const { ns, fetch } = relay();
    const out = await new AgentHostStageDispatcher(ns, writeScopeHostRefusal(ticketDb(null))).dispatch({ ...dispatch, runtime: 'remote' });
    expect(out).toEqual({ accepted: true, externalRef: 'd-1' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('without a refusal port nothing is refused', async () => {
    await expect(new AgentHostStageDispatcher(undefined).hostRefusal(dispatch)).resolves.toBeNull();
  });
});

describe('SwimlaneCoordinator.claimPullDispatch (claim door)', () => {
  const store = (claimed: DispatchLite | null) => ({ claimPendingDispatch: vi.fn(async () => claimed) }) as unknown as CoordinatorStore;
  const dispatcher = (refusal: string | null) => ({ dispatch: vi.fn(), hostRefusal: vi.fn(async () => refusal) });

  it('regression: a write-scoped dispatch is NOT handed to the worker — it is failed with the refusal and null comes back', async () => {
    const coordinator = new SwimlaneCoordinator(store(dispatch), dispatcher(WRITE_SCOPED_DISPATCH_REFUSAL));
    const report = vi.spyOn(coordinator, 'reportDispatchResult').mockResolvedValue(undefined);
    await expect(coordinator.claimPullDispatch(7, 'browser', 'tok')).resolves.toBeNull();
    expect(report).toHaveBeenCalledWith('d-1', 7, { status: 'failed', error: WRITE_SCOPED_DISPATCH_REFUSAL });
  });

  it('an unscoped dispatch is handed out unchanged', async () => {
    const coordinator = new SwimlaneCoordinator(store(dispatch), dispatcher(null));
    const report = vi.spyOn(coordinator, 'reportDispatchResult');
    await expect(coordinator.claimPullDispatch(7, 'browser', 'tok')).resolves.toBe(dispatch);
    expect(report).not.toHaveBeenCalled();
  });

  it('nothing claimed asks no refusal', async () => {
    const d = dispatcher(WRITE_SCOPED_DISPATCH_REFUSAL);
    await expect(new SwimlaneCoordinator(store(null), d).claimPullDispatch(7, 'browser', 'tok')).resolves.toBeNull();
    expect(d.hostRefusal).not.toHaveBeenCalled();
  });
});

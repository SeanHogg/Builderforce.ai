/**
 * The failover seam of the strict-pin decision (pipeline-bench D4, S5): a stranded host run re-delivered to another host carries
 * the server's decision made again — a stamp stored on the payload is dropped, and the decision applied — never the stored one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { HostCandidateRow } from './reaperRows';

const h = vi.hoisted(() => ({
  /** The models the decision pins (as a qualified Evermind head is pinned). */
  strict: new Set<string>(),
  sent: [] as Array<{ target: number; payload: Record<string, unknown> }>,
}));

vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  siblingDatabase: (_env: unknown, db: unknown) => db,
}));
vi.mock('../../infrastructure/database/agentHostOnline', () => ({ agentHostOnlineCondition: () => undefined }));
vi.mock('./writeAheadAllowlist', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./writeAheadAllowlist')>()),
  parseWriteAheadSupport: () => 1,
}));
vi.mock('./writeAheadIntents', () => ({
  loadWriteAheadRunState: async () => null,
  assessWriteAheadRunState: () => ({ safeToRedispatch: true }),
}));
vi.mock('./reaperCloudRequeue', () => ({
  persistRequeuedFlag: async (_db: unknown, row: { payload: string | null }) =>
    JSON.stringify({ ...(JSON.parse(row.payload ?? '{}') as Record<string, unknown>), reaperRequeued: true }),
}));
vi.mock('./hostDelivery', () => ({
  dispatchToAgentHost: async (_env: unknown, target: number, message: { payload?: string }) => {
    h.sent.push({ target, payload: JSON.parse(message.payload ?? '{}') as Record<string, unknown> });
    return true;
  },
}));
vi.mock('../audit/toolAuditWrite', () => ({ insertToolAudit: async () => undefined }));
// The decision's inputs: a tenant that may not choose a model, so only a model the Evermind precedence pins is strict.
vi.mock('./strictPinInputs', () => ({
  resolveDispatchRunModel: async (_env: unknown, _db: unknown, _tenantId: number, model: string | undefined) => (model ? { model } : {}),
  resolveDispatchEvermindPin: async (_env: unknown, _db: unknown, _tenantId: number, model: string) =>
    (h.strict.has(model) ? { evermindCoding: { model, qualified: true }, pinned: model } : {}),
  resolveDispatchTenantInputs: async () =>
    ({ effectivePlan: 'free', premiumOverride: false, premiumEntitled: false, isSuperadmin: false, byoVendors: [], registeredModels: [] }),
}));

import { redispatchHostRun } from './hostFailoverRedispatch';

const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 20 }] }) }) }) } as unknown as Db;
const executionRepo = { redispatchToHost: vi.fn(async () => undefined) };
const row = (payload: Record<string, unknown>): HostCandidateRow => ({
  id: 42, tenant_id: 1, agent_host_id: 10, cloud_agent_ref: null, payload: JSON.stringify(payload), error_message: null,
  task_id: 7, task_title: 'Build feature',
} as unknown as HostCandidateRow);

beforeEach(() => { h.strict.clear(); h.sent.length = 0; executionRepo.redispatchToHost.mockClear(); });

describe('redispatchHostRun: the re-delivered payload carries the server\'s decision', () => {
  it('regression: a stored modelStrict the decision does not make is dropped from the re-delivered payload', async () => {
    const ok = await redispatchHostRun({} as never, db, executionRepo as never, row({ writeAhead: 1, model: 'vendor/m', modelStrict: true }));
    expect(ok).toBe(true);
    expect(h.sent).toEqual([{ target: 20, payload: { writeAhead: 1, model: 'vendor/m', reaperRequeued: true } }]);
  });

  it('regression: a stored Evermind head the decision does not pin is re-delivered with no model, as the cloud drops it', async () => {
    await redispatchHostRun({} as never, db, executionRepo as never, row({ writeAhead: 1, model: 'evermind/head-1', modelStrict: true }));
    expect(h.sent[0]?.payload).toEqual({ writeAhead: 1, reaperRequeued: true });
  });

  it('regression: the server\'s decision is applied to the re-delivered payload', async () => {
    h.strict.add('evermind/head-1');
    await redispatchHostRun({} as never, db, executionRepo as never, row({ writeAhead: 1, model: 'evermind/head-1' }));
    expect(h.sent[0]?.payload).toEqual({ writeAhead: 1, model: 'evermind/head-1', reaperRequeued: true, modelStrict: true });
  });

  it('a payload with no model is re-delivered as stored, with no decision to make', async () => {
    await redispatchHostRun({} as never, db, executionRepo as never, row({ writeAhead: 1 }));
    expect(h.sent[0]?.payload).toEqual({ writeAhead: 1, reaperRequeued: true });
    expect(executionRepo.redispatchToHost).toHaveBeenCalledTimes(1);
  });
});

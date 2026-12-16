import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantPlan } from '../../domain/shared/types';
import { PlanLimitError } from '../../domain/tenant/planLimitError';
import { errorResponseBody } from '../../presentation/middleware/errorResponse';

const { usage, planRow, superadmin } = vi.hoisted(() => ({ usage: vi.fn(), planRow: vi.fn(), superadmin: vi.fn() }));
vi.mock('./tenantStorageUsageRepository', () => ({ getTenantStorageUsage: usage }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: planRow,
  effectivePlanOf: (row: { plan?: string } | null) => (row?.plan ?? 'free'),
}));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantHasLimitsExemptMember: superadmin }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { assertTenantStorageAvailable, tenantStorageStatus, tenantStorageCapBytes } from './tenantStorageCap';

const measured = (bytes: number) => ({ tenantId: 1, bytes, measuredAt: '2026-12-01T00:00:00.000Z', notified80At: null, notified100At: null });
/** A drizzle stand-in for the one seat-count read a Teams tenant makes. */
const seatDb = (seatCount: number) => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ seatCount }] }) }) }) }) as never;
const db = {} as never;
// regression: one byte format everywhere (2026-12-16) — plan allowances are binary sizes.
const MiB = 1024 * 1024;
const FREE_CAP = 50 * MiB;
const GiB = 1024 * MiB;

beforeEach(() => {
  usage.mockReset();
  planRow.mockReset();
  superadmin.mockReset();
  superadmin.mockResolvedValue(false);
  planRow.mockResolvedValue({ plan: TenantPlan.FREE, tenantUsageOverride: null });
});

describe('regression: storage cap blocks capped writers at 100%', () => {
  it('throws a 402 PlanLimitError carrying code, usedBytes, capBytes and plan when usage reaches the cap', async () => {
    // regression: one byte format everywhere (2026-12-16)
    usage.mockResolvedValue(measured(FREE_CAP));
    const refusal = await assertTenantStorageAvailable(db, 1).then(() => null, (error: unknown) => error);
    expect(refusal).toBeInstanceOf(PlanLimitError);
    const { status, body } = errorResponseBody(refusal);
    expect(status).toBe(402);
    // regression: one byte format everywhere (2026-12-16)
    expect(body).toMatchObject({ code: 'storage_cap_reached', usedBytes: FREE_CAP, capBytes: FREE_CAP, plan: 'free', upgradeRequired: true });
  });

  it('is also refused when usage is over the cap', async () => {
    usage.mockResolvedValue(measured(75_000_000));
    await expect(assertTenantStorageAvailable(db, 1)).rejects.toBeInstanceOf(PlanLimitError);
  });

  it('allows a write below the cap', async () => {
    // regression: one byte format everywhere (2026-12-16)
    usage.mockResolvedValue(measured(FREE_CAP - 1));
    await expect(assertTenantStorageAvailable(db, 1)).resolves.toBeUndefined();
  });
});

describe('regression: reads and deletes are allowed at the cap', () => {
  it('only the guard refuses: the status read reports capped and never throws', async () => {
    usage.mockResolvedValue(measured(60_000_000));
    // Reads, deletes, billing and auth never call assertTenantStorageAvailable; the status read
    // they might consult for display answers instead of refusing.
    // regression: one byte format everywhere (2026-12-16)
    await expect(tenantStorageStatus(db, 1)).resolves.toMatchObject({ capped: true, usedBytes: 60_000_000, capBytes: FREE_CAP });
  });

  it('a cleanup-exempt write (a delete\'s bookkeeping event) passes at the cap', async () => {
    usage.mockResolvedValue(measured(60_000_000));
    await expect(assertTenantStorageAvailable(db, 1, { exempt: 'cleanup' })).resolves.toBeUndefined();
    expect(usage).not.toHaveBeenCalled();
  });
});

describe('system-write exemption', () => {
  it.each(['consolidation', 'advisory', 'demo_seed', 'external_actor'] as const)('%s skips the cap without reading usage', async (exempt) => {
    usage.mockResolvedValue(measured(999_000_000));
    await expect(assertTenantStorageAvailable(db, 1, { exempt })).resolves.toBeUndefined();
    expect(usage).not.toHaveBeenCalled();
  });
});

describe('cap resolution', () => {
  it('allows a tenant that was never measured', async () => {
    usage.mockResolvedValue(null);
    await expect(assertTenantStorageAvailable(db, 1)).resolves.toBeUndefined();
  });

  it('fails open when the measurement cannot be read', async () => {
    usage.mockRejectedValue(new Error('operational db down'));
    await expect(assertTenantStorageAvailable(db, 1)).resolves.toBeUndefined();
  });

  it('multiplies the per-seat allowance by the purchased seats on Teams', async () => {
    planRow.mockResolvedValue({ plan: TenantPlan.TEAMS, tenantUsageOverride: null });
    // regression: one byte format everywhere (2026-12-16)
    await expect(tenantStorageCapBytes(seatDb(5), 1, undefined, { effectivePlan: TenantPlan.TEAMS, tenantUsageOverride: null })).resolves.toBe(5 * GiB);
    usage.mockResolvedValue(measured(4_000_000_000));
    await expect(assertTenantStorageAvailable(seatDb(5), 1)).resolves.toBeUndefined();
    usage.mockResolvedValue(measured(5 * GiB));
    await expect(assertTenantStorageAvailable(seatDb(5), 1)).rejects.toBeInstanceOf(PlanLimitError);
  });

  it('is never capped for a superadmin workspace or a -1 usage override', async () => {
    usage.mockResolvedValue(measured(900_000_000));
    superadmin.mockResolvedValue(true);
    await expect(assertTenantStorageAvailable(db, 1)).resolves.toBeUndefined();
    superadmin.mockResolvedValue(false);
    planRow.mockResolvedValue({ plan: TenantPlan.FREE, tenantUsageOverride: -1 });
    await expect(assertTenantStorageAvailable(db, 1)).resolves.toBeUndefined();
  });
});

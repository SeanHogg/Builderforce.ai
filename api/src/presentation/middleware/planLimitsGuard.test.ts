import { describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';

const mocks = vi.hoisted(() => ({
  superadmin: vi.fn(),
  plan: vi.fn(),
  hosts: vi.fn(),
  projects: vi.fn(),
  seats: vi.fn(),
}));

vi.mock('../../application/llm/tenantTokenAvailability', () => ({ tenantHasLimitsExemptMember: (...a: unknown[]) => mocks.superadmin(...a) }));
vi.mock('../../application/tenant/tenantPlanSnapshot', () => ({ resolveTenantEffectivePlan: (...a: unknown[]) => mocks.plan(...a) }));
vi.mock('../../application/tenant/tenantResourceCounts', () => ({
  countTenantAgentHosts: (...a: unknown[]) => mocks.hosts(...a),
  countTenantProjects: (...a: unknown[]) => mocks.projects(...a),
}));
vi.mock('../../application/tenant/seatCapacity', () => ({ seatCapacityForTenant: (...a: unknown[]) => mocks.seats(...a) }));

import { buildPlanLimitsGuard } from './planLimitsGuard';
import { planLimitRefusal } from './planLimitRefusal';

const guard = () => buildPlanLimitsGuard({} as never, {} as never);
const respond = (input: Parameters<typeof planLimitRefusal>[1]) =>
  planLimitRefusal({ json: (b: unknown, s: number) => new Response(JSON.stringify(b), { status: s }) } as unknown as Context, input);

describe('planLimitsGuard', () => {
  it('regression: a reached host / project / seat cap is the 402 plan_feature_unavailable with used and limit, not a 429 or an upgrade string', async () => {
    mocks.superadmin.mockResolvedValue(false);
    mocks.plan.mockResolvedValue('free');
    mocks.hosts.mockResolvedValue(99);
    mocks.projects.mockResolvedValue(99);
    mocks.seats.mockResolvedValue({ plan: 'free', maxSeats: 1, members: 1, pendingInvites: 1 });

    for (const check of [
      await guard().checkAgentHostLimit(1),
      await guard().checkProjectLimit(1),
      await guard().checkSeatLimit(1),
    ]) {
      expect(check).toMatchObject({ code: 'plan_feature_unavailable', plan: 'free' });
      expect(check).toHaveProperty('used');
      expect(check).toHaveProperty('limit');
      const res = respond(check!);
      expect(res.status).toBe(402);
      const body = (await res.json()) as { error?: string };
      expect(JSON.stringify(body)).not.toMatch(/Upgrade to/);
    }
  });

  it('a superadmin-bearing tenant is never limited', async () => {
    mocks.superadmin.mockResolvedValue(true);
    expect(await guard().checkAgentHostLimit(1)).toBeNull();
    expect(await guard().checkProjectLimit(1)).toBeNull();
    expect(await guard().checkSeatLimit(1)).toBeNull();
  });
});

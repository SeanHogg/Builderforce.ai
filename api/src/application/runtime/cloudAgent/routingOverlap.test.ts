import { expect, it, vi } from 'vitest';
import type { Env } from '../../../env';
import { resolveCloudRouting, runSubmitterLimitsExempt } from './routing';

const ports = vi.hoisted(() => ({ plan: vi.fn(), exempt: vi.fn() }));
vi.mock('../../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: ports.plan }));
vi.mock('../../../infrastructure/auth/usageLimitsExemptFlag', () => ({ resolveUsageLimitsExemptFlag: ports.exempt }));
vi.mock('../../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: async () => false }));

it('regression: plan lookup starts during exemption lookup and the decision waits for both', async () => {
  const env = {} as Env;
  let release!: (value: boolean) => void;
  ports.exempt.mockReturnValue(new Promise<boolean>((resolve) => { release = resolve; }));
  ports.plan.mockResolvedValue({ effectivePlan: 'free', premiumOverride: false, cardValidated: false, tenantUsageOverride: null });
  const exemption = runSubmitterLimitsExempt(env, 1, 2, { submittedBy: 'user:3' });
  const routing = resolveCloudRouting(env, 1, undefined, { limitsExempt: exemption });
  const started = ports.plan.mock.calls.length;
  release(false);
  expect(await routing).toMatchObject({ effectivePlan: 'free', limitsExempt: false, paidModelsAllowed: false });
  expect(ports.exempt).toHaveBeenCalledTimes(1);
  expect(ports.plan).toHaveBeenCalledTimes(1);
  expect(started).toBe(1);
});

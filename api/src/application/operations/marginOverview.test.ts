import { describe, expect, it } from 'vitest';
import {
  computeMargin,
  computeTenantMargin,
  containerCostCents,
  marginPct,
  paymentFeeCents,
  planChargesPerMonth,
  storageCostCents,
  type MarginInputs,
  type TenantMarginInput,
} from './marginOverview';
import { MAX_TENANTS_BELOW_TARGET } from './unitCosts';

const NOW = new Date('2026-12-06T10:00:00.000Z');

const tenant = (over: Partial<TenantMarginInput> & Pick<TenantMarginInput, 'tenantId'>): TenantMarginInput => ({
  name: `T${over.tenantId}`, plan: 'pro', revenueCents: 2900, billedYearly: false, containerMinutes: 0, storageBytes: 0, ...over,
});

const inputs = (over: Partial<MarginInputs> = {}): MarginInputs => ({
  month: '2026-12', tenants: [], aiCosts: [], databases: [], now: NOW, ...over,
});

describe('unit math', () => {
  it('prices the card fee as 2.9% + 30 cents, spreading the fixed part of a yearly charge over 12 months', () => {
    expect(paymentFeeCents(2900, planChargesPerMonth(false))).toBe(Math.round(2900 * 0.029 + 30));
    expect(paymentFeeCents(2900, planChargesPerMonth(true))).toBe(Math.round(2900 * 0.029 + 2.5));
    expect(paymentFeeCents(0, 1)).toBe(0);
  });

  it('prices container minutes and storage from the unit costs', () => {
    // The §1.2 standard-1 rate, $0.00123/min — the price card's number, not a copy.
    expect(containerCostCents(1000)).toBe(123);
    expect(storageCostCents(2_000_000_000)).toBe(70);
    expect(storageCostCents(0)).toBe(0);
  });

  it('reads margin as a percentage of revenue and null without revenue', () => {
    expect(marginPct(10_000, 2_500)).toBe(75);
    expect(marginPct(10_000, 12_000)).toBe(-20);
    expect(marginPct(0, 500)).toBeNull();
  });
});

describe('computeMargin', () => {
  it('always returns the four plan lines and the 70% target', () => {
    const result = computeMargin(inputs());
    expect(result.plans.map((p) => p.plan)).toEqual(['pro', 'teams', 'agenthost', 'api']);
    expect(result.targetPct).toBe(70);
    expect(result.month).toBe('2026-12');
    expect(result.computedAt).toBe(NOW.toISOString());
    expect(result.tenantsBelowTarget).toEqual([]);
  });

  it('sums revenue and every cost into the tenant\'s plan line', () => {
    const result = computeMargin(inputs({
      tenants: [
        tenant({ tenantId: 1, revenueCents: 2900, containerMinutes: 100, storageBytes: 1_000_000_000 }),
        tenant({ tenantId: 2, plan: 'teams', revenueCents: 10_000 }),
      ],
      aiCosts: [{ tenantId: 1, channel: 'direct', millicents: 500_000 }],
    }));
    const pro = result.plans.find((p) => p.plan === 'pro')!;
    expect(pro).toMatchObject({
      revenueCents: 2900, aiCostCents: 500, containerCostCents: 12, storageCostCents: 35, paymentFeeCents: paymentFeeCents(2900, 1),
    });
    expect(pro.marginPct).toBe(marginPct(2900, 500 + 12 + 35 + paymentFeeCents(2900, 1)));
    expect(result.plans.find((p) => p.plan === 'teams')?.revenueCents).toBe(10_000);
  });

  it('puts agenthost and api spend on their own zero-revenue lines, with no invented margin', () => {
    const result = computeMargin(inputs({
      tenants: [tenant({ tenantId: 1 })],
      aiCosts: [
        { tenantId: 1, channel: 'agenthost', millicents: 200_000 },
        { tenantId: 1, channel: 'api', millicents: 300_000 },
      ],
    }));
    expect(result.plans.find((p) => p.plan === 'agenthost')).toMatchObject({ revenueCents: 0, aiCostCents: 200, marginPct: null });
    expect(result.plans.find((p) => p.plan === 'api')).toMatchObject({ revenueCents: 0, aiCostCents: 300, marginPct: null });
    expect(result.plans.find((p) => p.plan === 'pro')?.aiCostCents).toBe(0);
  });

  it('lists only tenants under 70%, worst first, counting all of their spend', () => {
    const result = computeMargin(inputs({
      tenants: [
        tenant({ tenantId: 1 }),
        tenant({ tenantId: 2 }),
        tenant({ tenantId: 3 }),
      ],
      aiCosts: [
        { tenantId: 1, channel: 'direct', millicents: 100_000 },
        { tenantId: 2, channel: 'direct', millicents: 2_000_000 },
        { tenantId: 3, channel: 'api', millicents: 2_500_000 },
      ],
    }));
    expect(result.tenantsBelowTarget.map((t) => t.tenantId)).toEqual(['3', '2']);
    expect(result.tenantsBelowTarget[0]).toMatchObject({ name: 'T3', plan: 'pro' });
    expect(result.tenantsBelowTarget[0]!.marginPct).toBeLessThan(result.tenantsBelowTarget[1]!.marginPct);
  });

  it('bounds the below-target list', () => {
    const many = Array.from({ length: MAX_TENANTS_BELOW_TARGET + 10 }, (_, i) => tenant({ tenantId: i + 1 }));
    const aiCosts = many.map((t) => ({ tenantId: t.tenantId, channel: 'direct' as const, millicents: 5_000_000 }));
    expect(computeMargin(inputs({ tenants: many, aiCosts })).tenantsBelowTarget).toHaveLength(MAX_TENANTS_BELOW_TARGET);
  });

  it('passes the database sizes through and ignores spend of a tenant that is not paying', () => {
    const databases = [{ project: 'core' as const, bytes: 1, capBytes: 5 }];
    const result = computeMargin(inputs({ databases, aiCosts: [{ tenantId: 99, channel: 'direct', millicents: 9_000_000 }] }));
    expect(result.databases).toEqual(databases);
    expect(result.plans.every((p) => p.aiCostCents === 0)).toBe(true);
  });
});

describe('computeTenantMargin — the ONE per-tenant formula', () => {
  it('equals what the strip lists for a tenant under target, and the strip line sums it', () => {
    const t = tenant({ tenantId: 9, revenueCents: 1_200, billedYearly: true, containerMinutes: 900, storageBytes: 3_000_000_000 });
    const strip = computeMargin(inputs({ tenants: [t], aiCosts: [{ tenantId: 9, channel: 'direct', millicents: 150_000 }, { tenantId: 9, channel: 'api', millicents: 50_000 }] }));
    const own = computeTenantMargin({
      revenueCents: t.revenueCents, paymentCharges: planChargesPerMonth(true), aiCostCents: 200,
      containerMinutes: t.containerMinutes, storageBytes: t.storageBytes,
    });
    expect(strip.tenantsBelowTarget).toEqual([{ tenantId: '9', name: 'T9', plan: 'pro', marginPct: own.marginPct }]);
    const pro = strip.plans.find((p) => p.plan === 'pro')!;
    expect(pro).toMatchObject({ containerCostCents: own.containerCostCents, storageCostCents: own.storageCostCents, paymentFeeCents: own.paymentFeeCents });
  });
});

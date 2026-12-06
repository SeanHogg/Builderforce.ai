import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../../domain/shared/types';
import { PLAN_LIMITS } from '../../domain/tenant/planLimitTable';
import { DEFAULT_PRICING_DOCUMENT, pricingSummary, validatePricingDocument } from '../tenant/pricingConfiguration';
import { creditsForVendorCostMillicents } from './apiPriceCard';
import { creditExamplesFor } from './creditExamples';
import { buildPricingContract, limitRows } from './pricingContract';

const examples = { imageCredits: 4, videoSecondCredits: 5, typicalChatTurnCredits: 1 };
const contract = buildPricingContract({ plans: DEFAULT_PRICING_DOCUMENT.plans, publishedAt: '2026-12-10T00:00:00.000Z' }, examples);

describe('GET /api/pricing contract shape', () => {
  it('has one entry per tier with cents prices and the creditExamples block', () => {
    expect(contract.plans.map((p) => p.tier)).toEqual(['free', 'pro', 'teams']);
    expect(contract.effectiveFrom).toBe('2026-12-10T00:00:00.000Z');
    expect(contract.creditExamples).toEqual(examples);
    const pro = contract.plans[1]!;
    expect(pro.prices).toEqual({ monthlyCents: 1500, yearlyCents: 14400, perSeat: false, minimumSeats: 1 });
    expect(contract.plans[2]!.prices).toEqual({ monthlyCents: 1200, yearlyCents: 12000, perSeat: true, minimumSeats: 3 });
  });

  it('limit keys are PlanLimits field names and values come from the current table', () => {
    for (const plan of contract.plans) {
      const table = PLAN_LIMITS[plan.tier as TenantPlan];
      expect(plan.limits.map((l) => l.key).sort()).toEqual(Object.keys(table).sort());
      for (const row of plan.limits) expect(row.value).toBe(table[row.key]);
    }
  });

  it('gives every row a unit, flags for booleans', () => {
    const rows = limitRows(PLAN_LIMITS[TenantPlan.PRO]);
    expect(rows.find((r) => r.key === 'dataStorageBytesPerSeat')).toMatchObject({ unit: 'bytes' });
    expect(rows.find((r) => r.key === 'historyRetentionDays')).toMatchObject({ unit: 'days' });
    expect(rows.find((r) => r.key === 'aiCreditsMonthlyPerSeat')).toMatchObject({ unit: 'credits' });
    expect(rows.find((r) => r.key === 'fleetMesh')).toMatchObject({ unit: 'flag', value: true });
  });

  it('carries no English feature prose', () => {
    expect(JSON.stringify(contract)).not.toMatch(/features|excluded|tokens \/ day/);
  });
});

describe('credit examples', () => {
  it('regression: each example is the debit rule applied to a vendor cost, never a second formula', () => {
    const costs = { imageMillicents: 3_900, videoSecondMillicents: 15_000, chatTurnMillicents: 40 };
    const out = creditExamplesFor(costs);
    expect(out.imageCredits).toBe(creditsForVendorCostMillicents(costs.imageMillicents));
    expect(out.videoSecondCredits).toBe(creditsForVendorCostMillicents(costs.videoSecondMillicents));
    expect(out.typicalChatTurnCredits).toBe(creditsForVendorCostMillicents(costs.chatTurnMillicents));
  });

  it('a free or unpriced example costs zero credits', () => {
    expect(creditExamplesFor({ imageMillicents: 0, videoSecondMillicents: 0, chatTurnMillicents: 0 })).toEqual({ imageCredits: 0, videoSecondCredits: 0, typicalChatTurnCredits: 0 });
  });
});

describe('pricing document (prices only)', () => {
  it('regression: the default document carries the new prices and no feature text', () => {
    const summary = pricingSummary(DEFAULT_PRICING_DOCUMENT);
    expect(summary.pro).toMatchObject({ monthly: 15, yearly: 144 });
    expect(summary.teams).toMatchObject({ perSeatMonthly: 12, perSeatYearly: 120, minimumSeats: 3 });
    expect(summary.managedAgentHost.perAgentHostMonthly).toBe(39);
    for (const plan of DEFAULT_PRICING_DOCUMENT.plans) expect(plan).not.toHaveProperty('features');
  });

  it('regression: an old stored row with features still validates, and the lists are dropped', () => {
    const old = { ...DEFAULT_PRICING_DOCUMENT, plans: DEFAULT_PRICING_DOCUMENT.plans.map((p) => ({ ...p, features: ['1 AgentHost'], excluded: ['Fleet mesh'] })) };
    const out = validatePricingDocument(old);
    for (const plan of out.plans) {
      expect(plan).not.toHaveProperty('features');
      expect(plan).not.toHaveProperty('excluded');
    }
  });
});

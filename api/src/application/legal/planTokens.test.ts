import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICING_DOCUMENT } from '../tenant/pricingConfiguration';
import { buildPricingContract } from '../pricing/pricingContract';
import { formatLimitValue, renderPlanTokens } from './planTokens';

const contract = buildPricingContract(
  { plans: DEFAULT_PRICING_DOCUMENT.plans, publishedAt: '2026-12-10T00:00:00.000Z' },
  { imageCredits: 0, videoSecondCredits: 0, typicalChatTurnCredits: 0 },
);

describe('renderPlanTokens', () => {
  it('substitutes a token from the plan contract, with its unit', () => {
    expect(renderPlanTokens('Free keeps history for {{plan.free.historyRetentionDays}}.', contract)).toBe('Free keeps history for 90 days.');
    // regression: one byte format everywhere (2026-12-16)
    expect(renderPlanTokens('Allowance: {{plan.free.dataStorageBytesPerSeat}}', contract)).toBe('Allowance: 50.0 MB');
    expect(renderPlanTokens('{{plan.pro.dataStorageBytesPerSeat}} / {{plan.teams.historyRetentionDays}}', contract)).toBe('1.0 GB / 730 days');
  });

  it('tolerates spaces inside the braces and substitutes every occurrence', () => {
    expect(renderPlanTokens('{{ plan.pro.historyRetentionDays }} and {{plan.pro.historyRetentionDays}}', contract)).toBe('365 days and 365 days');
  });

  it('regression: an unknown tier or limit stays exactly as written, never blanked from legal text', () => {
    const text = '{{plan.gold.historyRetentionDays}} {{plan.pro.noSuchLimit}}';
    expect(renderPlanTokens(text, contract)).toBe(text);
  });

  it('leaves a document with no tokens untouched', () => {
    expect(renderPlanTokens('No tokens {here}.', contract)).toBe('No tokens {here}.');
  });

  it('regression: the value follows the plan table, so a limit change changes the page without a new version', () => {
    const changed = { plans: contract.plans.map((plan) => plan.tier === 'free'
      ? { ...plan, limits: plan.limits.map((l) => (l.key === 'historyRetentionDays' ? { ...l, value: 30 } : l)) }
      : plan) };
    expect(renderPlanTokens('{{plan.free.historyRetentionDays}}', changed)).toBe('30 days');
  });
});

describe('formatLimitValue', () => {
  it('states unlimited, flags and grouped counts', () => {
    expect(formatLimitValue({ value: -1, unit: 'count' })).toBe('unlimited');
    expect(formatLimitValue({ value: true, unit: 'flag' })).toBe('included');
    expect(formatLimitValue({ value: false, unit: 'flag' })).toBe('not included');
    expect(formatLimitValue({ value: 1500, unit: 'credits' })).toBe('1,500');
    expect(formatLimitValue({ value: 1, unit: 'days' })).toBe('1 day');
  });
});

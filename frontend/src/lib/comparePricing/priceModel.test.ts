import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import { realCatalogTranslator } from '@/test/realCatalogTranslations';
import type { ApiPriceCard } from '@/lib/apiPricingClient';
import { FIXTURE_NUMBERS, pricingContractFixture } from '@/lib/pricingContract.fixture';
import type { CompetitorPricingRow } from '@builderforce/compare-pricing';
import { buildPriceModel, type PriceFormatters, type PriceModel } from './priceModel';
import type { PriceScope } from './priceScope';

const t = realCatalogTranslator(en as Record<string, unknown>)('compare.pricing');
const translate = (key: string, values?: Record<string, string | number>) => t(key, values);

const fmt: PriceFormatters = {
  money: (usd) => `$${Number(usd.toFixed(2))}`,
  number: (value) => String(value),
  percent: (pct) => `${pct}%`,
  date: (iso) => `on ${iso}`,
};

/** Numbers that are NOT any real vendor's, so a pass cannot come from a typed price. */
const stamp = { observed: '2026-01-02', reviewer: 'fixture', reviewBy: '2026-01-30' };
const rowOf = (over: Partial<CompetitorPricingRow> & Pick<CompetitorPricingRow, 'key'>): CompetitorPricingRow => ({
  unit: 'dollar-credits', source: `https://example.com/${over.key}`, ...stamp, ...over,
});

const scopeOf = (mode: PriceScope['mode'], rows: CompetitorPricingRow[]): PriceScope => ({
  arena: mode === 'gateway' ? 'gateway' : 'agentic',
  mode,
  columns: rows.map((pricing) => ({ key: pricing.key, label: `L-${pricing.key}`, pricing })),
});

const CARD: ApiPriceCard = {
  passThroughFeePct: 7.7,
  requestFeeCents: 3,
  volumeTiers: [],
  savingsSharePct: 33,
  minimumTopUpCents: 2500,
  byo: { freeRequestFeeCents: 4, paidRequestFeeCents: 0 },
};

const cellsOf = (model: PriceModel, id: string) => model.rows.find((row) => row.id === id)?.cells;

describe('buildPriceModel (subscriptions)', () => {
  const vendor = rowOf({ key: 'acme', entryMonthlyUsd: 31, entryYearlyMonthlyUsd: 27, teamSeatMonthlyUsd: 44, teamMinimum: 6, unit: 'credits', includedNote: 'Some vendor terms.' });
  const model = buildPriceModel({ scope: scopeOf('plans', [vendor]), usLabel: 'Us', contract: pricingContractFixture(), card: null, t: translate, fmt });

  it('puts Builderforce first, then one column per priced vendor', () => {
    expect(model.columns.map((c) => [c.key, c.isUs])).toEqual([['builderforce', true], ['acme', false]]);
  });

  it('reads the Builderforce column from the pricing contract, never a typed number', () => {
    const contract = pricingContractFixture();
    expect(cellsOf(model, 'entry')![0]!.text).toContain('17.17');
    expect(cellsOf(model, 'entry')![0]!.note).toContain('11.78');
    expect(cellsOf(model, 'teamSeat')![0]!.text).toContain('13.13');
    expect(cellsOf(model, 'teamMinimum')![0]!.text).toContain(String(contract.plans[2]!.prices.minimumSeats));
    expect(cellsOf(model, 'included')![0]!.text).toContain(String(FIXTURE_NUMBERS.pro.credits));
    expect(cellsOf(model, 'cheapDefault')![0]!.text).toContain(String(FIXTURE_NUMBERS.pro.autoPer5h));
  });

  it('renders the vendor cells from its row', () => {
    expect(cellsOf(model, 'entry')![1]!.text).toContain('31');
    expect(cellsOf(model, 'entry')![1]!.note).toContain('27');
    expect(cellsOf(model, 'teamSeat')![1]!.text).toContain('44');
    expect(cellsOf(model, 'teamMinimum')![1]!.text).toContain('6');
    expect(cellsOf(model, 'included')![1]!.note).toBe('Some vendor terms.');
  });

  it('carries a "checked {date}, source" footnote on every vendor data cell and on no Builderforce cell', () => {
    for (const row of model.rows) {
      const [us, them] = row.cells;
      expect(us!.source, row.id).toBeUndefined();
      if (!them!.missing) {
        expect(them!.source?.href, row.id).toBe('https://example.com/acme');
        expect(them!.source?.checked, row.id).toContain('on 2026-01-02');
        expect(them!.source?.linkLabel, row.id).toContain('L-acme');
      } else {
        expect(them!.source, row.id).toBeUndefined();
      }
    }
  });

  it('regression: a changed contract price changes the Builderforce cell with no other edit', () => {
    const changed = pricingContractFixture();
    changed.plans.find((plan) => plan.tier === 'pro')!.prices.monthlyCents = 4242;
    const next = buildPriceModel({ scope: scopeOf('plans', [vendor]), usLabel: 'Us', contract: changed, card: null, t: translate, fmt });
    expect(cellsOf(next, 'entry')![0]!.text).toContain('42.42');
    expect(cellsOf(next, 'entry')![1]!.text).toBe(cellsOf(model, 'entry')![1]!.text);
  });

  it('regression: before the contract loads Builderforce shows dashes, never a fallback figure', () => {
    const loading = buildPriceModel({ scope: scopeOf('plans', [vendor]), usLabel: 'Us', contract: null, card: null, t: translate, fmt });
    for (const row of loading.rows) expect(row.cells[0]!.missing, row.id).toBe(true);
    expect(JSON.stringify(loading.rows.map((r) => r.cells[0]))).not.toMatch(/\d/);
  });

  it('omits a vendor field the source does not state, and drops a row nobody has data for', () => {
    const bare = rowOf({ key: 'bare', entryMonthlyUsd: 9 });
    const next = buildPriceModel({ scope: scopeOf('plans', [bare]), usLabel: 'Us', contract: null, card: null, t: translate, fmt });
    expect(cellsOf(next, 'entry')![1]!.text).toContain('9');
    expect(cellsOf(next, 'teamSeat')).toBeUndefined();
    expect(cellsOf(next, 'teamMinimum')).toBeUndefined();
    expect(cellsOf(next, 'cheapDefault')).toBeUndefined();
  });

  it('describes how a vendor meters usage from its unit, in words and no numbers', () => {
    for (const unit of ['dollar-credits', 'credits', 'tokens', 'quota', 'requests', 'markup-percent'] as const) {
      const next = buildPriceModel({ scope: scopeOf('plans', [rowOf({ key: 'u', unit, entryMonthlyUsd: 1 })]), usLabel: 'Us', contract: null, card: null, t: translate, fmt });
      expect(cellsOf(next, 'metering')![1]!.text, unit).not.toMatch(/\d|compare\.pricing/);
      expect(cellsOf(next, 'included')![1]!.text, unit).not.toMatch(/\d|compare\.pricing/);
    }
  });
});

describe('buildPriceModel (gateway)', () => {
  const rows = [
    rowOf({ key: 'tokenFee', unit: 'markup-percent', markupPercent: 5, markupBasis: 'tokens', freeAllowance: { amount: 7, basis: 'usd-month' } }),
    rowOf({ key: 'topUp', unit: 'markup-percent', markupPercent: 6, markupBasis: 'credit-purchases', freeAllowance: { amount: 41, basis: 'free-model-requests-day' } }),
    rowOf({ key: 'free', unit: 'markup-percent', markupPercent: 0, markupBasis: 'tokens' }),
    rowOf({ key: 'quote', unit: 'requests', includedNote: 'Custom only.' }),
    rowOf({ key: 'sub', unit: 'requests', entryMonthlyUsd: 52 }),
  ];
  const model = buildPriceModel({ scope: scopeOf('gateway', rows), usLabel: 'Us', contract: null, card: CARD, t: translate, fmt });

  it('reads the Builderforce column from the API price card', () => {
    expect(cellsOf(model, 'tokenMarkup')![0]!.text).toContain('7.7%');
    expect(cellsOf(model, 'topUpFee')![0]!.text).toContain('25');
    expect(cellsOf(model, 'byokFee')![0]!.text).toContain('4');
    expect(cellsOf(model, 'routingFee')![0]!.text).toContain('3');
    expect(cellsOf(model, 'routingFee')![0]!.note).toContain('33%');
  });

  it('places a vendor percentage in the row it is charged on', () => {
    const token = cellsOf(model, 'tokenMarkup')!;
    const topUp = cellsOf(model, 'topUpFee')!;
    expect(token[1]!.text).toContain('5%');
    expect(topUp[1]!.missing).toBe(true);
    // A fee charged on top-ups leaves the token price at the provider's list price.
    expect(token[2]!.text).not.toMatch(/6/);
    expect(token[2]!.missing).toBeFalsy();
    expect(topUp[2]!.text).toContain('6%');
    expect(token[3]!.text).toBe(t('noFee'));
  });

  it("shows each vendor's free allowance in its own unit, and Builderforce's from the price card", () => {
    const free = cellsOf(model, 'freeAllowance')!;
    expect(free[0]!.text).toBe(t('noFreeCredit'));
    expect(free[0]!.note).toContain('3');
    expect(free[1]!.text).toBe(t('freeAllowance.usd-month', { amount: '$7' }));
    expect(free[1]!.source?.href).toBe('https://example.com/tokenFee');
    expect(free[2]!.text).toBe(t('freeAllowance.free-model-requests-day', { amount: '41' }));
    expect(free[3]!.missing).toBe(true);
  });

  it('shows a custom quote as terms and a subscription as a monthly price', () => {
    expect(cellsOf(model, 'terms')![4]!.text).toBe('Custom only.');
    expect(cellsOf(model, 'subscription')![5]!.text).toContain('52');
  });

  it('regression: a changed price card changes the Builderforce cells with no other edit', () => {
    const next = buildPriceModel({ scope: scopeOf('gateway', rows), usLabel: 'Us', contract: null, card: { ...CARD, passThroughFeePct: 9.9 }, t: translate, fmt });
    expect(cellsOf(next, 'tokenMarkup')![0]!.text).toContain('9.9%');
  });

  it('shows no Builderforce number before the card loads', () => {
    const loading = buildPriceModel({ scope: scopeOf('gateway', rows), usLabel: 'Us', contract: null, card: null, t: translate, fmt });
    for (const row of loading.rows) expect(row.cells[0]!.missing, row.id).toBe(true);
  });
});

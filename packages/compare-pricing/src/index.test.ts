import { describe, expect, it } from 'vitest';
import rawPricing from './competitorPricing.json';
import { COMPETITOR_PRICING, PRICING_UNITS, pricingRowFor, type CompetitorPricingRow } from './index';

const REQUIRED: (keyof CompetitorPricingRow)[] = ['key', 'unit', 'source', 'observed', 'reviewer', 'reviewBy'];
const NUMBERS = ['entryMonthlyUsd', 'entryYearlyMonthlyUsd', 'teamSeatMonthlyUsd', 'teamMinimum', 'markupPercent'] as const;
const KNOWN = new Set<string>([...REQUIRED, ...NUMBERS, 'includedNote', 'markupBasis', 'freeAllowance']);
const BASES = ['tokens', 'credit-purchases', 'unified-credits'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

describe('competitorPricing.json matches CompetitorPricingRow', () => {
  it('is a non-empty array with one row per vendor key', () => {
    expect(Array.isArray(rawPricing)).toBe(true);
    expect(rawPricing.length).toBeGreaterThan(0);
    const keys = (rawPricing as { key: string }[]).map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every row its required fields, a known unit and ISO dates', () => {
    for (const row of rawPricing as Record<string, unknown>[]) {
      for (const field of REQUIRED) expect(typeof row[field], `${String(row.key)}.${field}`).toBe('string');
      expect(PRICING_UNITS as readonly string[], String(row.key)).toContain(row.unit);
      expect(row.observed as string).toMatch(ISO_DAY);
      expect(row.reviewBy as string).toMatch(ISO_DAY);
      expect(String(row.source)).toMatch(/^https:\/\//);
    }
  });

  it('types every optional field as the row type declares it, and carries no undeclared field', () => {
    for (const row of rawPricing as Record<string, unknown>[]) {
      for (const field of Object.keys(row)) expect(KNOWN.has(field), `${String(row.key)} has undeclared "${field}"`).toBe(true);
      for (const field of NUMBERS) {
        if (row[field] !== undefined) expect(typeof row[field] === 'number' && (row[field] as number) >= 0, `${String(row.key)}.${field}`).toBe(true);
      }
      if (row.includedNote !== undefined) expect(typeof row.includedNote).toBe('string');
      if (row.markupBasis !== undefined) expect(BASES).toContain(row.markupBasis);
      if (row.markupPercent !== undefined) expect(row.markupBasis, `${String(row.key)} markupPercent needs a basis`).toBeDefined();
    }
  });
});

describe('pricingRowFor', () => {
  it('finds a researched vendor and returns undefined for an unknown one', () => {
    const first = COMPETITOR_PRICING[0]!;
    expect(pricingRowFor(first.key)).toBe(first);
    expect(pricingRowFor('no-such-vendor')).toBeUndefined();
  });

  it('looks in the rows it is given', () => {
    const rows: CompetitorPricingRow[] = [{ key: 'x', unit: 'credits', source: 'https://x.test', observed: '2026-12-01', reviewer: 'op', reviewBy: '2026-12-20' }];
    expect(pricingRowFor('x', rows)).toBe(rows[0]);
  });
});

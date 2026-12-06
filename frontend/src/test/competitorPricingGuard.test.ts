// @vitest-environment node

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * `check-compare-vendor-facts.mjs` also guards `competitorPricing.json` (docs/specs/zero-cost-platform.md
 * §9.1): same source stamp, same expiry rule, and numbers only as data, never in catalog text.
 */
const guard = new URL('../../scripts/check-compare-vendor-facts.mjs', import.meta.url);
let directory: string;

function utcDay(offset: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

interface PriceRow { [field: string]: unknown }

function priceRow(over: PriceRow = {}): PriceRow {
  return {
    key: 'acme',
    entryMonthlyUsd: 20,
    unit: 'credits',
    source: 'https://example.com/pricing',
    observed: utcDay(-1),
    reviewer: 'operator',
    reviewBy: utcDay(14),
    ...over,
  };
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'builderforce-competitor-pricing-'));
  mkdirSync(join(directory, 'scripts'));
  mkdirSync(join(directory, 'src', 'i18n', 'messages'), { recursive: true });
  mkdirSync(join(directory, 'src', 'lib', 'content'), { recursive: true });
  copyFileSync(guard, join(directory, 'scripts', 'check-compare-vendor-facts.mjs'));
  for (const locale of ['en', 'zh', 'es', 'fr', 'de']) {
    writeFileSync(join(directory, 'src', 'i18n', 'messages', `${locale}.json`), JSON.stringify({ compare: { competitors: {} } }));
  }
  writeFileSync(join(directory, 'src', 'lib', 'content', 'compareVendorFactSources.json'), '[]');
});

afterEach(() => rmSync(directory, { recursive: true }));

/** The fixture price file the guard is pointed at (the real one lives in packages/compare-pricing). */
const pricingFile = () => join(directory, 'competitorPricing.json');

function run(rows: PriceRow[] | null) {
  if (rows) writeFileSync(pricingFile(), JSON.stringify(rows));
  return spawnSync(process.execPath, [join(directory, 'scripts', 'check-compare-vendor-facts.mjs')], { encoding: 'utf8', env: { ...process.env, COMPETITOR_PRICING_JSON: pricingFile() } });
}

describe('competitorPricing.json in check-compare-vendor-facts', () => {
  it('accepts a current, fully stamped price row', () => {
    const result = run([priceRow()]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('1 price rows current');
  });

  it('regression: fails an expired pricing row, with the instruction to re-check it', () => {
    const result = run([priceRow({ observed: utcDay(-15), reviewBy: utcDay(-1) })]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('[expired] acme');
    expect(result.stderr).toContain('competitorPricing.json');
  });

  it('regression: a row still passes the day before it expires and fails the day after', () => {
    expect(run([priceRow({ observed: utcDay(-29), reviewBy: utcDay(1) })]).status).toBe(0);
    expect(run([priceRow({ observed: utcDay(-31), reviewBy: utcDay(-1) })]).status).toBe(1);
  });

  it('rejects a review window longer than 30 days', () => {
    const result = run([priceRow({ observed: utcDay(0), reviewBy: utcDay(31) })]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('more than 30 days after observed');
  });

  it('rejects a missing stamp field and a non-https source', () => {
    const result = run([priceRow({ reviewer: undefined, source: 'http://example.com' })]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('`reviewer` is missing');
    expect(result.stderr).toContain('source must be an https:// primary-source URL');
  });

  it('rejects two rows for one vendor', () => {
    const result = run([priceRow(), priceRow()]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('duplicate price row');
  });

  it('rejects an unknown unit and a negative or non-numeric price', () => {
    const result = run([priceRow({ unit: 'gold', entryMonthlyUsd: -3, teamSeatMonthlyUsd: '40' })]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('unit must be one of');
    expect(result.stderr).toContain('entryMonthlyUsd must be a non-negative number');
    expect(result.stderr).toContain('teamSeatMonthlyUsd must be a non-negative number');
  });

  it('accepts a gateway row with a markup and its basis, and a custom-quote row with only a note', () => {
    const result = run([
      priceRow({ key: 'gw', entryMonthlyUsd: undefined, unit: 'markup-percent', markupPercent: 5, markupBasis: 'tokens' }),
      priceRow({ key: 'quote', entryMonthlyUsd: undefined, unit: 'requests', includedNote: 'Custom only.' }),
    ]);
    expect(result.status, result.stderr).toBe(0);
  });

  it('rejects a markup with no basis, and a row that states nothing', () => {
    const result = run([
      priceRow({ key: 'gw', entryMonthlyUsd: undefined, unit: 'markup-percent', markupPercent: 5 }),
      priceRow({ key: 'empty', entryMonthlyUsd: undefined }),
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('markupPercent needs a markupBasis');
    expect(result.stderr).toContain('states no price, markup or terms');
  });

  it('does not require the file to exist', () => {
    const result = run(null);
    expect(result.status, result.stderr).toBe(0);
  });

  it('fails a file that is not valid JSON', () => {
    writeFileSync(pricingFile(), '{ not json');
    const result = spawnSync(process.execPath, [join(directory, 'scripts', 'check-compare-vendor-facts.mjs')], { encoding: 'utf8', env: { ...process.env, COMPETITOR_PRICING_JSON: pricingFile() } });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('[pricing] competitorPricing.json could not be read');
  });
});

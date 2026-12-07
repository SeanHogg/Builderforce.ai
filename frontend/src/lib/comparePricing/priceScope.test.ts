import { describe, expect, it } from 'vitest';
import { arenaColumns, arenaForCompetitor, COMPARE_ARENAS, COMPETITOR_SEO } from '@/lib/content/compare';
import { COMPETITOR_PRICING, pricingRowFor, type CompetitorPricingRow } from '@builderforce/compare-pricing';
import { parsePriceTable } from './parsePriceTable';
import { resolvePriceScope } from './priceScope';

const row = (key: string): CompetitorPricingRow => ({
  key, unit: 'credits', entryMonthlyUsd: 1, source: 'https://example.com', observed: '2026-01-01', reviewer: 'x', reviewBy: '2026-01-30',
});

describe('resolvePriceScope', () => {
  it('compares an arena against every priced vendor in it, in registry order', () => {
    const scope = resolvePriceScope({ arena: 'builders' })!;
    expect(scope.mode).toBe('plans');
    expect(scope.columns.map((c) => c.key)).toEqual(['lovable', 'replit', 'v0', 'bolt', 'base44']);
  });

  it('uses gateway rows for the gateway arena', () => {
    expect(resolvePriceScope({ arena: 'gateway' })!.mode).toBe('gateway');
    expect(resolvePriceScope({ competitor: 'requesty' })!.mode).toBe('gateway');
  });

  it('resolves one vendor and finds its arena', () => {
    const scope = resolvePriceScope({ competitor: 'lovable' })!;
    expect(scope.arena).toBe('builders');
    expect(scope.columns.map((c) => c.key)).toEqual(['lovable']);
  });

  it('accepts the leaf URL slug as well as the column key', () => {
    expect(resolvePriceScope({ competitor: 'claude-code' })!.columns[0]!.key).toBe('claudeCode');
    expect(resolvePriceScope({ competitor: 'vercel-ai-gateway' })!.columns[0]!.key).toBe('vercelAiGateway');
  });

  it('narrows an arena to one vendor when both are given', () => {
    const scope = resolvePriceScope({ arena: 'gateway', competitor: 'requesty' })!;
    expect(scope.mode).toBe('gateway');
    expect(scope.columns.map((c) => c.key)).toEqual(['requesty']);
  });

  it('splits Cursor and Windsurf into two priced columns', () => {
    const keys = resolvePriceScope({ arena: 'agentic' })!.columns.map((c) => c.key);
    expect(keys).toContain('cursor');
    expect(keys).toContain('windsurf');
  });

  it('compares several named vendors of one arena, by key or slug, in registry order', () => {
    const scope = resolvePriceScope({ competitor: ['windsurf', 'cursor'] })!;
    expect(scope.arena).toBe('agentic');
    expect(scope.columns.map((c) => c.key)).toEqual(['cursor', 'windsurf']);
    expect(resolvePriceScope({ competitor: ['claude-code', 'cursor'] })!.columns.map((c) => c.key)).toEqual(['cursor', 'claudeCode']);
  });

  it('is null when a listed vendor is unknown or belongs to another arena', () => {
    expect(resolvePriceScope({ competitor: ['cursor', 'nope'] })).toBeNull();
    expect(resolvePriceScope({ competitor: ['cursor', 'lovable'] })).toBeNull();
  });

  it('is null for an unknown arena or vendor, and for a vendor with no researched price', () => {
    expect(resolvePriceScope({ arena: 'nope' })).toBeNull();
    expect(resolvePriceScope({ competitor: 'nope' })).toBeNull();
    expect(resolvePriceScope({ competitor: 'openhands' })).toBeNull();
    expect(resolvePriceScope({})).toBeNull();
  });

  it('regression: a vendor without a pricing row is left out, never shown with invented cells', () => {
    const scope = resolvePriceScope({ arena: 'agentic' }, [row('copilot')])!;
    expect(scope.columns.map((c) => c.key)).toEqual(['copilot']);
  });

  it('is null for an arena none of whose vendors has a price (delivery trackers)', () => {
    expect(resolvePriceScope({ arena: 'delivery' })).toBeNull();
  });
});

describe('the bundled competitor price rows', () => {
  const columns = new Set(COMPARE_ARENAS.flatMap((arena) => arenaColumns(arena).map((c) => c.key)));

  it('has a row only for a vendor that is a comparison column', () => {
    expect(COMPETITOR_PRICING.filter((r) => !columns.has(r.key)).map((r) => r.key)).toEqual([]);
  });

  it('has one row per vendor', () => {
    const keys = COMPETITOR_PRICING.map((r) => r.key);
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  });

  it('prices every vendor the spec names in the three priced arenas', () => {
    for (const key of ['copilot', 'cursor', 'windsurf', 'claudeCode', 'devin', 'lovable', 'replit', 'v0', 'bolt', 'base44', 'openrouter', 'requesty', 'vercelAiGateway', 'cloudflareAiGateway', 'portkey', 'notDiamond']) {
      expect(pricingRowFor(key), key).toBeDefined();
    }
  });

  it('stamps every row with an https source, the operator reviewer and a 30-day window', () => {
    for (const r of COMPETITOR_PRICING) {
      expect(r.source, r.key).toMatch(/^https:\/\//);
      expect(r.reviewer, r.key).toBe('operator');
      expect(Date.parse(r.reviewBy) - Date.parse(r.observed), r.key).toBeLessThanOrEqual(30 * 86_400_000);
    }
  });
});

describe('every new comparison page', () => {
  it.each(['windsurf', 'lovable', 'replit', 'v0', 'bolt', 'base44', 'requesty', 'vercelAiGateway', 'cloudflareAiGateway', 'notDiamond'])(
    'regression: %s is a column of an arena and has a COMPETITOR_SEO row',
    (key) => {
      expect(arenaForCompetitor(key), key).toBeDefined();
      expect(COMPETITOR_SEO[key], key).toBeDefined();
    },
  );

  it('regression: the leaf slugs are the ones the spec names', () => {
    const slugs = Object.values(COMPETITOR_SEO).map((v) => v.slug);
    for (const slug of ['windsurf', 'lovable', 'replit', 'v0', 'bolt', 'base44', 'requesty', 'vercel-ai-gateway', 'cloudflare-ai-gateway', 'not-diamond']) {
      expect(slugs).toContain(slug);
    }
  });

  it('regression: the builders arena exists with its five vendors', () => {
    expect(COMPARE_ARENAS.find((a) => a.key === 'builders')!.competitors.map((c) => c.key)).toEqual(['lovable', 'replit', 'v0', 'bolt', 'base44']);
  });
});

describe('parsePriceTable', () => {
  it('parses an arena, a competitor, or both', () => {
    expect(parsePriceTable('{"arena":"builders"}')).toEqual({ arena: 'builders', competitor: undefined });
    expect(parsePriceTable('{"competitor":"lovable"}')).toEqual({ arena: undefined, competitor: 'lovable' });
    expect(parsePriceTable('{"arena":"gateway","competitor":"requesty"}')).toEqual({ arena: 'gateway', competitor: 'requesty' });
    expect(parsePriceTable('{"competitor":["cursor","windsurf"]}')).toEqual({ arena: undefined, competitor: ['cursor', 'windsurf'] });
  });

  it('rejects anything that would render an empty table', () => {
    for (const bad of ['', 'not json', '[]', '"x"', '{}', '{"arena":4}', '{"arena":"unknown"}', '{"competitor":"openhands"}', '{"competitor":[]}', '{"competitor":["cursor",4]}']) {
      expect(parsePriceTable(bad), bad).toBeNull();
    }
  });
});

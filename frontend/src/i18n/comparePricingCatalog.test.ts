import { describe, expect, it } from 'vitest';
import en from './messages/en.json';
import zh from './messages/zh.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import de from './messages/de.json';
import { arenaColumns, COMPARE_ARENAS } from '@/lib/content/compare';
import { FREE_ALLOWANCE_BASES, PRICING_UNITS } from '@builderforce/compare-pricing';

const CATALOGS = { en, zh, es, fr, de } as unknown as Record<string, { compare: Record<string, any> }>;
const LOCALES = Object.keys(CATALOGS);

/** Every string leaf of a catalog subtree with its dotted path. */
function strings(node: unknown, prefix = ''): Array<[string, string]> {
  if (typeof node === 'string') return [[prefix, node]];
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) => strings(value, prefix ? `${prefix}.${key}` : key));
}

/** A string with its ICU placeholders removed, so `{count, plural, one {# seat}}` is not mistaken for a number. */
const withoutPlaceholders = (text: string) => text.replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '');

const PRICING_KEYS = [
  'heading', 'headingGateway', 'featureHeader', 'footnote',
  'row.entry', 'row.teamSeat', 'row.teamMinimum', 'row.included', 'row.metering', 'row.cheapDefault',
  'row.tokenMarkup', 'row.topUpFee', 'row.byokFee', 'row.routingFee', 'row.freeAllowance', 'row.subscription', 'row.terms',
  'perMonth', 'perSeatMonth', 'yearlyEquivalent', 'seats', 'creditsIncluded', 'meteringBuilderforce', 'cheapDefault', 'unlimited',
  'noFee', 'providerList', 'minTopUp', 'byokFee', 'perRequest', 'savingsShare', 'checked', 'source', 'sourceLabel',
  'noFreeCredit', 'freeModels', ...FREE_ALLOWANCE_BASES.map((basis) => `freeAllowance.${basis}`),
  ...PRICING_UNITS.flatMap((unit) => [`meteredIn.${unit}`, `metering.${unit}`]),
  'markupBasis.tokens', 'markupBasis.credit-purchases', 'markupBasis.unified-credits',
];

const PRICED_COLUMNS = COMPARE_ARENAS.flatMap((arena) => (arena.priced ?? []).map((column) => column.key));
const NEW_LEAVES = ['windsurf', 'lovable', 'replit', 'v0', 'bolt', 'base44', 'requesty', 'vercelAiGateway', 'cloudflareAiGateway', 'notDiamond'];

describe.each(LOCALES)('%s compare price copy', (locale) => {
  const compare = CATALOGS[locale]!.compare;
  const at = (path: string) => path.split('.').reduce<any>((node, part) => node?.[part], compare.pricing);

  it('carries every label and format the price table reads', () => {
    expect(PRICING_KEYS.filter((key) => typeof at(key) !== 'string' || !at(key).trim())).toEqual([]);
  });

  it('regression: states no number (prices come from data, not catalog text)', () => {
    const numbers = strings(compare.pricing)
      .filter(([, text]) => /\d/.test(withoutPlaceholders(text)))
      .map(([key]) => key);
    expect(numbers).toEqual([]);
  });

  it.each(NEW_LEAVES)('has a label and a leaf narrative for %s with no number in it', (key) => {
    expect(compare.competitorLabels[key], `label ${key}`).toBeTruthy();
    const leaf = compare.competitors[key];
    for (const field of ['tagline', 'summary', 'verdict']) {
      expect(typeof leaf?.[field] === 'string' && leaf[field].trim().length > 0, `${key}.${field}`).toBe(true);
      expect(/\d/.test(String(leaf?.[field]).replace(/Base44/g, '')), `${key}.${field} states a number`).toBe(false);
    }
  });

  it('gives every priced-only column and every new arena the copy its page renders', () => {
    for (const key of PRICED_COLUMNS) expect(compare.competitors[key], key).toBeTruthy();
    const builders = compare.arenas.builders;
    expect(builders.label.trim()).not.toBe('');
    expect(builders.categories.map((c: { id: string }) => c.id)).toEqual([
      'builders-idea-to-app', 'builders-where-it-runs', 'builders-ownership', 'builders-team',
    ]);
    expect(builders.faq.length).toBeGreaterThan(0);
  });

  it('regression: the builders arena states no number in any cell', () => {
    const numbers = strings(builders(compare).categories).filter(([, text]) => /\d/.test(text)).map(([key]) => key);
    expect(numbers).toEqual([]);
  });

  it('keeps Cursor and Windsurf as two labels', () => {
    expect(compare.competitorLabels.cursor).toBe('Cursor');
    expect(compare.competitorLabels.windsurf).toBe('Windsurf');
  });
});

function builders(compare: Record<string, any>) {
  return compare.arenas.builders as { categories: unknown };
}

describe('the comparison registry', () => {
  it('lists every new leaf as a vendor column of some arena', () => {
    const columns = new Set(COMPARE_ARENAS.flatMap((arena) => arenaColumns(arena).map((c) => c.key)));
    for (const key of NEW_LEAVES) expect(columns.has(key), key).toBe(true);
  });
});

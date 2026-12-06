import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';

const CATALOGS = { en, zh, es, fr, de } as unknown as Record<string, Record<string, any>>;
const SOURCE = fs.readFileSync(path.join(__dirname, 'PricingPageClient.tsx'), 'utf8');

describe('regression: the pricing page renders no hand-written plan feature text', () => {
  it.each(Object.keys(CATALOGS))('%s catalog has no pricing.planFeatures array', (locale) => {
    expect(CATALOGS[locale]!.pricing.planFeatures).toBeUndefined();
  });

  it('the page reads neither the catalog array nor the contract\'s feature strings', () => {
    expect(SOURCE).not.toMatch(/planFeatures/);
    expect(SOURCE).not.toMatch(/\.features\b/);
    expect(SOURCE).not.toMatch(/\.excluded\b/);
  });

  it('the plan table and the card limits come from the pricing contract components', () => {
    expect(SOURCE).toMatch(/PlanComparisonTable/);
    expect(SOURCE).toMatch(/PlanLimitHighlights/);
    expect(SOURCE).toMatch(/usePricingContract/);
  });

  it('mounts the API tab from the shared pricing component', () => {
    expect(SOURCE).toMatch(/from '@\/components\/pricing\/ApiPricingTab'/);
    expect(SOURCE).toMatch(/<ApiPricingTab \/>/);
  });
});

describe('regression: swept copy states no per-day token, image or video allowance, and no typed plan counts', () => {
  const STALE = /tokens? ?\/ ?day|tokens a day|images? ?\/ ?day|video seconds|1 AgentHost|Up to 3 AgentHosts|50,000 tokens|\$29|\$20 ?\/ ?seat|\$49/i;
  const copyOf = (locale: string) => {
    const c = CATALOGS[locale]!;
    return JSON.stringify([
      c.pricing.anonBannerDesc,
      c.marketing.content.faq.pricing,
      c.manager.autonomyPaused,
      c.brain.allowance,
      c.board.allowance,
    ]);
  };

  it.each(Object.keys(CATALOGS))('%s sweep keys carry none of the retired wording', (locale) => {
    expect(copyOf(locale)).not.toMatch(STALE);
  });

  it.each(Object.keys(CATALOGS))('%s pricing.limit labels and formats match English key for key', (locale) => {
    expect(Object.keys(CATALOGS[locale]!.pricing.limit).sort()).toEqual(Object.keys(en.pricing.limit).sort());
    expect(Object.keys(CATALOGS[locale]!.pricing.limitFormat).sort()).toEqual(Object.keys(en.pricing.limitFormat).sort());
  });

  it.each(Object.keys(CATALOGS))('regression: %s has no unused home.pricingTeaser copy (the homepage reads the contract)', (locale) => {
    expect(CATALOGS[locale]!.home.pricingTeaser).toBeUndefined();
  });

  it.each(Object.keys(CATALOGS))('%s example-equivalent formats exist and take a count', (locale) => {
    const equiv = CATALOGS[locale]!.pricing.limitFormat.equiv as Record<string, string>;
    for (const key of ['chatTurns', 'images', 'videoSeconds']) expect(equiv[key], key).toContain('{count');
  });

  it.each(Object.keys(CATALOGS))('%s limit formats take their counts as placeholders', (locale) => {
    const f = CATALOGS[locale]!.pricing.limitFormat as Record<string, string>;
    for (const key of ['credits', 'minutes', 'perFiveHours', 'days']) expect(f[key], key).toContain('{count');
    expect(f.perSeat).toContain('{value}');
  });
});

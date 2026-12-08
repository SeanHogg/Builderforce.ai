import { describe, expect, it } from 'vitest';
import en from './messages/en.json';
import zh from './messages/zh.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import de from './messages/de.json';

type Catalog = Record<string, any>;
const CATALOGS: Record<string, Catalog> = { en, zh, es, fr, de };

describe('plan names and "Upgrade" live once, in common', () => {
  it.each(Object.keys(CATALOGS))('%s: common.plan names every tier and common.upgrade is set', (locale) => {
    const common = CATALOGS[locale]!.common;
    for (const tier of ['free', 'pro', 'teams', 'enterprise']) {
      expect(typeof common.plan[tier], `${locale} common.plan.${tier}`).toBe('string');
    }
    expect(typeof common.upgrade).toBe('string');
  });

  it.each(Object.keys(CATALOGS))('%s: regression: the per-feature copies are gone', (locale) => {
    const c = CATALOGS[locale]!;
    expect(c.planBadge.tier).toBeUndefined();
    expect(c.planBadge.upgrade).toBeUndefined();
    expect(c.billing.planName).toBeUndefined();
    expect(c.insights.aihub.consumption.planName).toBeUndefined();
    expect(c.workStatus.plans).toBeUndefined();
    expect(c.workStatus.upgrade).toBeUndefined();
    expect(c.planLimitWall.actions.upgrade).toBeUndefined();
    expect(c.brain.upgrade).toBeUndefined();
    expect(c.brain.allowance.upgrade).toBeUndefined();
    expect(c.board.allowance.upgrade).toBeUndefined();
  });

  it.each(Object.keys(CATALOGS))('%s: regression: admin plan-name groups are gone, common.plan covers margin lines', (locale) => {
    const c = CATALOGS[locale]!;
    expect(c.admin.tenantDetail.overview.plan).toBeUndefined();
    expect(c.admin.operations.margin.planName).toBeUndefined();
    expect(typeof c.common.plan.agenthost).toBe('string');
    expect(typeof c.common.plan.api).toBe('string');
  });
});

describe('workStatus catalog shape', () => {
  const shape = (node: unknown, prefix = ''): string[] =>
    node && typeof node === 'object'
      ? Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => shape(v, `${prefix}${k}.`))
      : [prefix.slice(0, -1)];

  it('regression: all 5 locales share one workStatus key set, with usageEmpty and billing.incomplete as strings', () => {
    const expected = shape(en.workStatus).sort();
    for (const [locale, c] of Object.entries(CATALOGS)) {
      expect(shape(c.workStatus).sort(), `${locale} workStatus keys`).toEqual(expected);
      expect(typeof c.workStatus.usageEmpty, `${locale} usageEmpty`).toBe('string');
      expect(typeof c.workStatus.billing.incomplete, `${locale} billing.incomplete`).toBe('string');
    }
  });
});

describe('prices are never typed into the English catalog', () => {
  it('regression: en.json holds no dollar amount (prices come from the API)', () => {
    expect(JSON.stringify(en)).not.toMatch(/\$[0-9]/);
  });

  it.each(Object.keys(CATALOGS))('%s: the formatted-amount placeholders survive translation', (locale) => {
    const c = CATALOGS[locale]!;
    expect(c.creationCanvas.costUnderOneCent).toContain('{amount}');
    expect(c.creationCanvas.pitch.label.rule.fundingCap).toContain('{amount}');
  });
});

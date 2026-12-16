import { describe, expect, it } from 'vitest';
import { EVIDENCE_LEVELS, MATURITY_LEVELS, RADAR_CATEGORIES } from '@builderforce/ai-brief-contract';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';

type Branch = { [key: string]: string | Branch };
const catalogs: Record<string, Branch> = { en, zh, es, fr, de } as unknown as Record<string, Branch>;

const leaf = (catalog: Branch, path: string): string | undefined => {
  let node: string | Branch | undefined = catalog;
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
};

const required = [
  ...RADAR_CATEGORIES.map((key) => `aiBrief.category.${key}`),
  ...EVIDENCE_LEVELS.flatMap((key) => [`aiBrief.evidence.${key}`, `aiBrief.evidenceHelp.${key}`]),
  ...MATURITY_LEVELS.map((key) => `aiBrief.maturity.${key}`),
];

/** Every key the aiBrief components read; a missing one renders as a raw key path. */
const chrome = [
  'title', 'seo.title', 'seo.description', 'seo.ogTitle', 'seo.libraryTitle', 'seo.libraryDescription',
  'seo.libraryOgTitle', 'seo.issueTitle', 'seo.notFoundTitle', 'nav.label', 'nav.backToBlog', 'nav.latest',
  'nav.library', 'card.label', 'card.eyebrow', 'card.readToday', 'card.browseLibrary', 'card.emptyHeading',
  'card.emptyDescription', 'card.openBrief', 'card.loading', 'library.freshTitle', 'library.freshDescription',
  'issue.eyebrow',
  'issue.itemsHeading', 'issue.emptyTitle', 'issue.emptyDescription', 'item.maturity', 'item.openSource',
  'item.publishedOn', 'item.whyItMatters', 'item.novelty', 'item.relevance', 'item.scoreOf', 'item.repo',
  'item.license', 'item.benchmark', 'recommendations.heading', 'recommendations.intro', 'recommendations.rank',
  'recommendations.basedOn', 'recommendations.copyAria', 'recommendations.promptIntro',
  'recommendations.promptWhyItMatters', 'archive.heading', 'archive.itemCount', 'archive.loadMore', 'archive.loading',
  'archive.error', 'library.eyebrow', 'library.heading', 'library.description', 'library.searchPlaceholder',
  'library.searchLabel', 'library.categoryLabel', 'library.allCategories', 'library.emptyTitle',
  'library.emptyDescription', 'library.clear', 'library.loadMore', 'library.loading', 'library.error',
  'library.retry', 'email.title', 'email.help', 'email.unsubscribedAll', 'email.guestPrompt',
  'email.createAccount', 'email.on', 'email.off', 'email.error',
].map((key) => `aiBrief.${key}`);

describe('aiBrief catalogs', () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    it(`${locale}: every category, evidence and maturity key has a label`, () => {
      const missing = required.filter((path) => !leaf(catalog, path)?.trim());
      expect(missing).toEqual([]);
    });

    it(`${locale}: every UI string the brief components read exists`, () => {
      const missing = chrome.filter((path) => !leaf(catalog, path)?.trim());
      expect(missing).toEqual([]);
    });

    it(`${locale}: the settings opt-out names the Daily AI Brief`, () => {
      expect(leaf(catalog, 'settings.emailPrefs.digests')).toBe(leaf(catalog, 'aiBrief.title'));
      expect(leaf(catalog, 'settings.emailPrefs.digestsHelp')?.trim()).toBeTruthy();
    });
  }

  it('translates the labels (non-English locales differ from English for categories)', () => {
    for (const locale of ['zh', 'es', 'fr', 'de']) {
      expect(leaf(catalogs[locale], 'aiBrief.category.local-inference')).not.toBe(leaf(catalogs.en, 'aiBrief.category.local-inference'));
    }
  });
});

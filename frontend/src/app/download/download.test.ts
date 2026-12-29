import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';
import { classifyShell } from '@/lib/shellRouting';
import { isUnknownRootSlug } from '@/lib/rootRoutes';
import { destTitleKey, footerColumns, PUBLIC_DESTINATIONS } from '@/lib/publicDestinations';
import { DOWNLOAD_FAQ_KEY, downloadPageSchema } from '@/lib/downloadSchema';
import { DOWNLOAD_PAGE_PATH } from '@/lib/desktop/downloadPage';
import { LOCALE_ENTRY_ROOTS } from '@/middleware';

type Catalog = Record<string, unknown>;
const CATALOGS: Record<string, Catalog> = { en, zh, es, fr, de };

function at(catalog: Catalog, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);
}

/** Every leaf path of a value, arrays indexed — the shape two catalogs must share. */
function shape(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => shape(item, `${prefix}.${i}`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => shape(v, `${prefix}.${k}`));
  return [prefix];
}

/** A next-intl-shaped reader over one real catalog, for the JSON-LD builder. */
function reader(catalog: Catalog) {
  const t = (key: string) => {
    const value = at(catalog, key);
    return typeof value === 'string' ? value : key;
  };
  t.raw = (key: string) => at(catalog, key);
  return t;
}

describe('/download route', () => {
  it('is a public marketing page, declared in the root route matrix', () => {
    expect(classifyShell(DOWNLOAD_PAGE_PATH)).toBe('public');
    expect(isUnknownRootSlug(DOWNLOAD_PAGE_PATH)).toBe(false);
  });

  it('takes first-visit locale detection like the other marketing entry pages', () => {
    expect(LOCALE_ENTRY_ROOTS).toContain('download');
  });

  it('is in the sitemap', () => {
    const sitemap = readFileSync(join(__dirname, '..', 'sitemap.ts'), 'utf8');
    expect(sitemap).toContain('`${BASE}/download`');
  });

  it('is a public destination listed in the footer\'s Product column', () => {
    const row = PUBLIC_DESTINATIONS.find((entry) => entry.id === 'download');
    expect(row?.marketingHref).toBe(DOWNLOAD_PAGE_PATH);
    const product = footerColumns().find((column) => column.titleKey === 'colProduct');
    expect(product?.links.map((link) => link.id)).toContain('download');
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      expect(typeof at(catalog, destTitleKey(row!)), locale).toBe('string');
    }
  });
});

describe('download copy', () => {
  const english = shape(at(en, 'download')).sort();

  it.each(Object.keys(CATALOGS))('%s has the same download keys as English, none empty', (locale) => {
    const catalog = CATALOGS[locale];
    expect(shape(at(catalog, 'download')).sort()).toEqual(english);
    const empty = english.filter((path) => !String(at(catalog, `download${path}`) ?? '').trim());
    expect(empty).toEqual([]);
  });

  it.each(Object.keys(CATALOGS))('%s keeps the {file} placeholder in the port note', (locale) => {
    expect(String(at(CATALOGS[locale], 'download.cli.portNote'))).toContain('{file}');
  });

  it('emits the FAQ the page renders as FAQPage JSON-LD', () => {
    const schema = downloadPageSchema(reader(en));
    const faqPage = schema['@graph'].find((node) => (node as { '@type'?: string })['@type'] === 'FAQPage') as { mainEntity: unknown[] };
    expect(faqPage.mainEntity).toHaveLength((at(en, DOWNLOAD_FAQ_KEY) as unknown[]).length);
  });
});

describe('stale local-model copy', () => {
  it.each(Object.keys(CATALOGS))('regression: %s no longer says the desktop app manages Ollama or supervises bfi serve', (locale) => {
    const catalog = CATALOGS[locale];
    const desktopPoint = String(at(catalog, 'desktopApp.points.4.desc'));
    const inferenceGets = String(at(catalog, 'openSource.packages.inference.gets.4'));
    expect(desktopPoint).toContain('bfi');
    expect(inferenceGets).not.toContain('bfi serve');
    expect(String(at(catalog, 'compare.arenas.agentic.categories.1.rows.1.feature'))).not.toContain('Ollama');
    expect(String(at(catalog, 'agents.faq.1.answer'))).not.toContain('Ollama');
    expect(String(at(catalog, 'compare.arenas.agentic.faq.4.answer'))).not.toContain('Ollama');
    expect(String(at(catalog, 'compare.arenas.agentic.faq.5.answer'))).not.toContain('Ollama');
    expect(String(at(catalog, 'compare.arenas.agentic.faq.0.answer'))).not.toContain('Ollama');
    expect(String(at(catalog, 'compare.arenas.agentic.faq.0.answer'))).toContain('bfi');
  });

  it.each(Object.keys(CATALOGS))('regression: %s end-user copy does not name VS Code or an editor fork', (locale) => {
    const catalog = CATALOGS[locale];
    expect(String(at(catalog, 'desktopApp.points.1.desc'))).not.toContain('VS Code');
    expect(String(at(catalog, 'compare.arenas.agentic.faq.5.answer'))).not.toMatch(/fork|分支/i);
  });

  it.each(Object.keys(CATALOGS))('regression: %s pricing FAQ says local models are free and training is on Pro and Teams', (locale) => {
    const pricing = at(CATALOGS[locale], 'marketing.content.faq.pricing') as { question: string; answer: string }[];
    const local = pricing.find((item) => item.question.includes('BuilderForce Desktop'));
    expect(local?.answer).toMatch(/Pro/);
    expect(local?.answer).toMatch(/Teams/);
  });
});

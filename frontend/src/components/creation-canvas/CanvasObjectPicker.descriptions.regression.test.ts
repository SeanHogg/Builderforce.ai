import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { LOCALES, type Locale } from '@/i18n/config';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';
import { CREATION_PALETTE_GROUPS } from './creationObjectRegistry';

const CATALOGS: Record<Locale, Record<string, unknown>> = { en, zh, es, fr, de } as never;

/*
 * The picker builds `objectDescription.<kind>` from the registry, so no literal `t(…)` key names a missing one:
 * 33 kinds, "Pull request" among them, showed the raw key as their description.
 */
describe('canvas object picker descriptions', () => {
  it.each(LOCALES)('regression: %s describes every kind the picker lists', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    const kinds = CREATION_PALETTE_GROUPS.flatMap(({ items }) => items.map(({ kind }) => kind));
    expect(kinds).toContain('pullRequest');
    expect(kinds.filter((kind) => {
      const key = `creationCanvas.objectDescription.${kind}`;
      return !t.has(key as never) || !t(key as never).trim();
    })).toEqual([]);
  });
});

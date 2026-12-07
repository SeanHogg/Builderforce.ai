import { describe, expect, it } from 'vitest';
import { PLAN_LIMIT_CODES } from '@builderforce/spend-contract';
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

/** The wall reads `planLimitWall.<code>.title|body` for every code the 402 contract can carry. */
describe('PlanLimitWall copy registry', () => {
  it.each(Object.keys(catalogs))('regression: %s has a title and body for every plan-limit code', (locale) => {
    const missing = PLAN_LIMIT_CODES.flatMap((code) => [`planLimitWall.${code}.title`, `planLimitWall.${code}.body`])
      .filter((path) => !leaf(catalogs[locale]!, path)?.trim());
    expect(missing).toEqual([]);
  });
});

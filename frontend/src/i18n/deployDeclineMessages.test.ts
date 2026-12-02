import { describe, expect, it } from 'vitest';
import de from './messages/de.json';
import en from './messages/en.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import zh from './messages/zh.json';
import { DEPLOY_DECLINE_CODES, deployDeclineKey } from '@/lib/siteApi';

const CATALOGS = { en, zh, es, fr, de } as Record<string, unknown>;

function lookup(catalog: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);
}

describe('Deploy-target decline copy', () => {
  it.each(Object.keys(CATALOGS))('every decline code has copy in %s', (locale) => {
    // SitePublishPanel resolves these under the `ide` namespace.
    for (const code of DEPLOY_DECLINE_CODES) {
      const key = `ide.${deployDeclineKey(code)}`;
      const text = lookup(CATALOGS[locale], key);
      expect(typeof text, `${locale}:${key}`).toBe('string');
      expect((text as string).length).toBeGreaterThan(10);
    }
    expect(typeof lookup(CATALOGS[locale], 'ide.deployTargets.loadFailed'), `${locale}:loadFailed`).toBe('string');
  });

  it('holds no copy for a code the server does not send', () => {
    const known = new Set<string>(DEPLOY_DECLINE_CODES);
    for (const locale of Object.keys(CATALOGS)) {
      expect(Object.keys(lookup(CATALOGS[locale], 'ide.deployTargets.reason') as object).filter((k) => !known.has(k))).toEqual([]);
    }
  });
});

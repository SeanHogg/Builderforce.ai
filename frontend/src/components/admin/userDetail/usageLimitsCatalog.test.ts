/**
 * Registry-key test (AGENTS.md): every label key in `USAGE_LIMITS_CHOICES` and every literal key
 * the control renders, resolved under `admin` against EVERY locale catalog.
 */
import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';
import { USAGE_LIMITS_CHOICES, USAGE_LIMITS_COPY_KEYS } from './UsageLimitsControl';

const CATALOGS: Record<string, unknown> = { en, zh, es, fr, de };

const resolve = (catalog: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);

describe('usage limits control catalog', () => {
  const keys = [...USAGE_LIMITS_CHOICES.map((choice) => choice.labelKey), ...USAGE_LIMITS_COPY_KEYS].map((key) => `admin.${key}`);

  it.each(Object.keys(CATALOGS))('%s resolves every choice and copy key to a string', (locale) => {
    for (const key of keys) {
      expect(typeof resolve(CATALOGS[locale], key), `${locale}:${key}`).toBe('string');
    }
  });
});

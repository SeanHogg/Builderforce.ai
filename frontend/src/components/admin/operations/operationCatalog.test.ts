import { describe, expect, it } from 'vitest';
import { OPERATION_KEYS } from '../../../../../packages/operations-contract/src/index';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';

type OpCatalog = Record<string, { label?: string; description?: string }>;
const CATALOGS: Record<string, unknown> = { en, zh, es, fr, de };
const opsOf = (catalog: unknown): OpCatalog =>
  ((catalog as { admin: { operations: { op: OpCatalog } } }).admin.operations.op);

describe('Operations page catalog', () => {
  it.each(Object.keys(CATALOGS))('regression: %s names and describes every registered operation', (locale) => {
    const ops = opsOf(CATALOGS[locale]);
    for (const key of OPERATION_KEYS) {
      expect(ops[key]?.label, `${locale}:${key}.label`).toBeTruthy();
      expect(ops[key]?.description, `${locale}:${key}.description`).toBeTruthy();
    }
  });

  it('carries no label for an operation that is no longer registered', () => {
    expect(Object.keys(opsOf(en)).sort()).toEqual([...OPERATION_KEYS].sort());
  });

  it('regression: the plan-change and storage operations are labelled in every language', () => {
    for (const locale of Object.keys(CATALOGS)) {
      for (const key of ['plan-change-notice', 'plan-price-migrate', 'billing-reconcile', 'tenant-storage-usage']) {
        expect(opsOf(CATALOGS[locale])[key]?.label, `${locale}:${key}`).toBeTruthy();
      }
    }
  });
});

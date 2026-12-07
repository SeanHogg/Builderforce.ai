/**
 * Registry-key test (AGENTS.md): every key the workspace drawer builds from data
 * (`tenantDetailRegistryKeys`) AND every literal key its components and the margin strip call, resolved
 * against EVERY locale catalog — not catalog-to-catalog parity, which a key missing from all would pass.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';
import { TENANT_DETAIL_NAMESPACE, tenantDetailRegistryKeys } from './tenantDetailLabels';

const CATALOGS: Record<string, unknown> = { en, zh, es, fr, de };
const SOURCES = [
  'TenantDetailDrawer.tsx', 'TenantOverviewTab.tsx', 'TenantBillingHistoryTab.tsx', 'RefundDialog.tsx',
  'TenantCostsTab.tsx', 'TenantMembersTab.tsx', 'useLedgerAmount.ts', '../operations/MarginStrip.tsx',
];

const resolve = (catalog: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);

/** `const x = useTranslations('ns')` then `x('literal.key'…)` → `ns.literal.key`, for the drawer's namespace only. */
function literalKeys(): string[] {
  const keys: string[] = [];
  for (const file of SOURCES) {
    const source = readFileSync(join(__dirname, file), 'utf8');
    const namespaces = new Map([...source.matchAll(/const (\w+) = useTranslations\('([^']+)'\)/g)].map((m) => [m[1]!, m[2]!]));
    for (const [, fn, key] of source.matchAll(/\b(\w+)\('([A-Za-z_][\w.]*)'/g)) {
      const ns = namespaces.get(fn!);
      if (ns?.startsWith(TENANT_DETAIL_NAMESPACE)) keys.push(`${ns}.${key}`);
    }
  }
  return keys;
}

describe('workspace detail drawer catalog', () => {
  const registry = tenantDetailRegistryKeys().map((key) => `${TENANT_DETAIL_NAMESPACE}.${key}`);
  const literals = literalKeys();
  // The overview's cycle labels are built from the two billing cycles.
  const cycles = ['monthly', 'yearly'].map((cycle) => `${TENANT_DETAIL_NAMESPACE}.overview.cycle.${cycle}`);

  it('finds the literal keys it is meant to check', () => {
    expect(literals.length).toBeGreaterThan(60);
  });

  it.each(Object.keys(CATALOGS))('%s resolves every registry and literal key to a string', (locale) => {
    for (const key of [...registry, ...literals, ...cycles]) {
      expect(typeof resolve(CATALOGS[locale], key), `${locale}:${key}`).toBe('string');
    }
  });
});

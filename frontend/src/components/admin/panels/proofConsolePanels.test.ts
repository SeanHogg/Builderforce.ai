import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAdminRoute } from '@/lib/adminGroups';
import en from '@/i18n/messages/en.json';
import zh from '@/i18n/messages/zh.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import de from '@/i18n/messages/de.json';

const CATALOGS: Record<string, Record<string, unknown>> = { en, zh, es, fr, de } as never;
const read = (rel: string) => readFileSync(join(__dirname, rel), 'utf8');

const lookup = (catalog: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);

/** Every `t('key')` / `t(\`prefix.${...}\`)` the panel reads, as concrete catalog keys. */
const panelKeys = (source: string, namespace: string, dynamic: Record<string, string[]>): string[] => {
  const keys = new Set<string>();
  for (const m of source.matchAll(/\bt\('([A-Za-z.\-]+)'/g)) keys.add(m[1]!);
  for (const [prefix, values] of Object.entries(dynamic)) for (const v of values) keys.add(`${prefix}.${v}`);
  return [...keys].map((key) => `${namespace}.${key}`);
};

describe('regression: the proof queue and pilot report live in the admin console (UX-G008)', () => {
  it('both are Growth sub-views of /admin, registered as data', () => {
    expect(resolveAdminRoute('growth', 'proof-queue').sub.subKey).toBe('proofQueue');
    expect(resolveAdminRoute('growth', 'pilot-report').sub.subKey).toBe('pilotReport');
    const page = readFileSync(join(__dirname, '../../../app/admin/page.tsx'), 'utf8');
    expect(page).toContain('proofQueue: ProofQueuePanel');
    expect(page).toContain('pilotReport: PilotReportPanel');
  });

  it('load through the typed admin client and useAdminData, never a query in the component', () => {
    const queue = read('ProofQueuePanel.tsx');
    const pilot = read('PilotReportPanel.tsx');
    expect(queue).toContain('adminApi.proofQueue()');
    expect(pilot).toContain('adminApi.proofPilotReport()');
    for (const source of [queue, pilot]) {
      expect(source).toMatch(/useAdminData/);
      expect(source).not.toMatch(/\bfetch\(/);
    }
  });

  it('resolve every string they render in all five locales', () => {
    const keys = [
      ...panelKeys(read('ProofQueuePanel.tsx'), 'admin.proofQueue', { urgency: ['today', 'this-week', 'no-rush'] }),
      ...panelKeys(read('PilotReportPanel.tsx'), 'admin.pilotReport', {
        used: ['daily', 'weekly', 'no'],
        gone: ['very', 'somewhat', 'not'],
      }),
      'admin.sub.proofQueue',
      'admin.sub.pilotReport',
    ];
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      const missing = keys.filter((key) => typeof lookup(catalog, key) !== 'string');
      expect(missing, locale).toEqual([]);
    }
  });

  it('regression: nest the dynamic label keys so next-intl can resolve them (no flat dotted keys)', () => {
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      const queue = lookup(catalog, 'admin.proofQueue') as Record<string, unknown>;
      const pilot = lookup(catalog, 'admin.pilotReport') as Record<string, unknown>;
      const dotted = [...Object.keys(queue), ...Object.keys(pilot)].filter((key) => key.includes('.'));
      expect(dotted, locale).toEqual([]);
    }
  });

  it('regression: show the empty state only when the load did not fail', () => {
    for (const file of ['ProofQueuePanel.tsx', 'PilotReportPanel.tsx']) {
      expect(read(file), file).toMatch(/rows\.length === 0 \? \(error \? null : <p className="text-muted"/);
    }
  });

  it('regression: render their rows through the ONE shared Collection, never a hand-rolled table', () => {
    for (const file of ['ProofQueuePanel.tsx', 'PilotReportPanel.tsx']) {
      const source = read(file);
      expect(source, file).toContain('<LocalCollection');
      expect(source, file).toMatch(/CollectionDescriptor</);
      expect(source, file).not.toMatch(/<table\b|data-table/);
    }
  });

  it('translate the new strings rather than copying English', () => {
    for (const locale of ['zh', 'es', 'fr', 'de']) {
      expect(lookup(CATALOGS[locale]!, 'admin.proofQueue.title'), locale).not.toBe(lookup(CATALOGS.en!, 'admin.proofQueue.title'));
      expect(lookup(CATALOGS[locale]!, 'admin.pilotReport.empty'), locale).not.toBe(lookup(CATALOGS.en!, 'admin.pilotReport.empty'));
    }
  });
});

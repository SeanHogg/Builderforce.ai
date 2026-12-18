/**
 * HOST-G016 — Admin ▸ Growth ▸ Feature demand: the operator sees how many people (and workspaces)
 * asked for custom domains, with when, through the typed admin client and the ONE shared Collection.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAdminRoute } from '@/lib/adminGroups';
import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

const api = vi.hoisted(() => ({ featureDemand: vi.fn() }));

vi.mock('@/lib/adminApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminApi')>()),
  adminApi: api,
}));

// The shared Collection is covered by its own tests; here each row's cells are enough.
vi.mock('@/components/pm/LocalCollection', () => ({
  LocalCollection: ({ rows, descriptor }: { rows: unknown[]; descriptor: { rowId: (row: unknown) => string; columns: Array<{ key: string; cell: (row: unknown) => React.ReactNode }> } }) => (
    <ul data-testid="feature-demand-rows">
      {rows.map((row) => (
        <li key={descriptor.rowId(row)}>{descriptor.columns.map((column) => <span key={column.key}>{column.cell(row)}</span>)}</li>
      ))}
    </ul>
  ),
}));

const { default: FeatureDemandPanel } = await import('./FeatureDemandPanel');

const CATALOGS: Record<string, Record<string, unknown>> = { en, de, es, fr, zh } as never;
const lookup = (catalog: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);
const source = readFileSync(join(__dirname, 'FeatureDemandPanel.tsx'), 'utf8');

beforeEach(() => {
  api.featureDemand.mockReset();
});

describe('regression: FeatureDemandPanel counts custom-domain demand (HOST-G016)', () => {
  it('shows people and workspaces per feature, and each ask', async () => {
    api.featureDemand.mockResolvedValue({
      features: [{ feature: 'platform:custom-domain', people: 3, workspaces: 2, firstAt: '2026-12-17T10:00:00.000Z', lastAt: '2026-12-18T10:00:00.000Z' }],
      rows: [{ id: 1, feature: 'platform:custom-domain', tenantId: 7, tenantName: 'Acme', email: 'ada@example.com', source: 'project:42', createdAt: '2026-12-18T10:00:00.000Z' }],
    });
    render(<FeatureDemandPanel />);

    const section = await screen.findByRole('region', { name: 'admin.featureDemand.feature.customDomain' });
    expect(section).toHaveTextContent('3');
    expect(section).toHaveTextContent('2');
    expect((await screen.findAllByText('ada@example.com')).length).toBeGreaterThan(0);
    expect(api.featureDemand).toHaveBeenCalledTimes(1);
  });

  it('states zero demand with the empty message rather than nothing', async () => {
    api.featureDemand.mockResolvedValue({
      features: [{ feature: 'platform:custom-domain', people: 0, workspaces: 0, firstAt: null, lastAt: null }],
      rows: [],
    });
    render(<FeatureDemandPanel />);
    expect(await screen.findByText('admin.featureDemand.empty')).toBeInTheDocument();
    expect(screen.getByText('admin.featureDemand.never')).toBeInTheDocument();
  });

  it('is a Growth sub-view of /admin, loaded through useAdminData and the shared Collection', () => {
    expect(resolveAdminRoute('growth', 'feature-demand').sub.subKey).toBe('featureDemand');
    const page = readFileSync(join(__dirname, '../../../app/admin/page.tsx'), 'utf8');
    expect(page).toContain('featureDemand: FeatureDemandPanel');
    expect(source).toContain('adminApi.featureDemand()');
    expect(source).toMatch(/useAdminData/);
    expect(source).toContain('<LocalCollection');
    expect(source).not.toMatch(/\bfetch\(|<table\b/);
  });

  it('resolves every string it renders in all five locales, translated', () => {
    const keys = [
      ...new Set([...source.matchAll(/\bt\('([A-Za-z.]+)'/g)].map((m) => `admin.featureDemand.${m[1]}`)),
      'admin.featureDemand.feature.customDomain',
      'admin.sub.featureDemand',
    ];
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      expect(keys.filter((key) => typeof lookup(catalog, key) !== 'string'), locale).toEqual([]);
    }
    for (const locale of ['de', 'es', 'fr', 'zh']) {
      for (const key of ['admin.featureDemand.title', 'admin.featureDemand.empty', 'admin.featureDemand.feature.customDomain']) {
        expect(lookup(CATALOGS[locale]!, key), `${locale}: ${key}`).not.toBe(lookup(CATALOGS.en!, key));
      }
    }
  });
});

import { drizzle } from 'drizzle-orm/pg-proxy';
import { expect, it, vi } from 'vitest';
import { readAds, readAdSets } from './adSetService';

vi.mock('./adsService', () => ({ callerFor: () => ({}), write: vi.fn() }));

for (const read of [readAds, readAdSets]) {
  it(read.name + ' batches distinct records and maps returned IDs by external key', async () => {
    const remote = Array.from({ length: 501 }, (_, index) => ({
      externalId: String(index), name: 'name-' + index, externalCampaignId: 'parent', externalAdSetId: 'parent',
    }));
    remote.push({ ...remote[0]!, name: 'changed' }, { ...remote[0]!, externalId: '' });
    const inserts: string[] = [];
    const db = drizzle(async (sql, params) => {
      if (sql.startsWith('select')) return { rows: [[99, 'parent']] };
      inserts.push(sql);
      expect(params).toContain(99);
      if (inserts.length === 1) {
        expect(params).toContain('changed');
        expect(params).not.toContain('name-0');
        return { rows: [[12, '1'], [11, '0']] };
      }
      return { rows: [[13, '500']] };
    });
    const account = { provider: { network: 'test', identity: async () => ({}),
      listAds: async () => remote, listAdSets: async () => remote } };
    type Args = Parameters<typeof read>;
    const rows = await read(db as unknown as Args[0], {} as Args[1], 7, account as unknown as Args[3]);
    expect(inserts).toHaveLength(2);
    for (const sql of inserts) {
      expect(sql).toMatch(/on conflict .*tenant_id.*external_id.*do update set .*excluded.*returning/i);
    }
    expect(rows.slice(0, 2).map(row => row.id)).toEqual([11, 12]);
    expect(rows.slice(-3).map(row => row.id)).toEqual([13, 11, null]);
  });
}

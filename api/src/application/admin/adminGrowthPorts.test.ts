import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_e: unknown, key: string, load: () => Promise<unknown>) => ({ key, value: await load() }),
}));
vi.mock('./outcomeValueRollup', () => ({ getOutcomeValueRollup: async (_d: unknown, f: unknown) => f }));

const rowsOf = (rows: unknown[]) => Object.assign([], { rows });
const { listSuspectAccounts, revokeSuspectVerification, suspectRevokeIds, SUSPECT_REVOKE_MAX } = await import('./adminSuspectAccounts');
const { listSalesLeads, updateSalesLeadStatus, SALES_LEAD_STATUSES } = await import('./adminLeads');
const { listCreationSessions } = await import('./adminCreationSessions');
const { cachedOutcomeValueRollup } = await import('./adminOutcomeMetrics');
const { listProjectsForGovernance, updateProjectGovernance } = await import('./adminProjectGovernance');
const sqlText = (db: ReturnType<typeof fakeDb>) => new PgDialect().sqlToQuery(db.calls[0]!.args[0] as SQL);

describe('suspect accounts', () => {
  it('lists rows and never includes superadmins', async () => {
    const db = fakeDb([rowsOf([{ id: 'u' }])]);
    expect(await listSuspectAccounts(db as unknown as Db)).toEqual([{ id: 'u' }]);
    expect(sqlText(db).sql).toContain('is_superadmin = false');
  });
  it('keeps only non-empty string ids and caps them', () => {
    expect(suspectRevokeIds(['a', '', 3, 'b'])).toEqual(['a', 'b']);
    expect(suspectRevokeIds(undefined)).toEqual([]);
    expect(suspectRevokeIds(Array.from({ length: 900 }, (_, i) => `u${i}`))).toHaveLength(SUSPECT_REVOKE_MAX);
  });
  it('revoke counts changed rows and excludes superadmins in SQL', async () => {
    const db = fakeDb([rowsOf([{ id: 'a' }, { id: 'b' }])]);
    expect(await revokeSuspectVerification(db as unknown as Db, ['a', 'b'])).toBe(2);
    expect(sqlText(db).sql).toContain('is_superadmin = false');
  });
});

describe('sales leads', () => {
  it('filters by status only when given', async () => {
    const all = fakeDb([rowsOf([])]);
    await listSalesLeads(all as unknown as Db, '');
    expect(sqlText(all).sql).not.toContain('WHERE status');
    const one = fakeDb([rowsOf([{ id: 1 }])]);
    expect(await listSalesLeads(one as unknown as Db, 'new')).toEqual([{ id: 1 }]);
    expect(sqlText(one).sql).toContain('WHERE status');
  });
  it('update returns the lead or null', async () => {
    expect(await updateSalesLeadStatus(fakeDb([rowsOf([])]) as unknown as Db, '1', 'closed')).toBeNull();
    expect(await updateSalesLeadStatus(fakeDb([rowsOf([{ id: 1, status: 'closed' }])]) as unknown as Db, '1', 'closed')).toEqual({ id: 1, status: 'closed' });
    expect(SALES_LEAD_STATUSES).toContain('qualified');
  });
});

describe('creation sessions + outcome metrics', () => {
  it('returns the session rows', async () => {
    expect(await listCreationSessions(fakeDb([rowsOf([{ id: 's' }])]) as unknown as Db)).toEqual([{ id: 's' }]);
  });
  it('keys the outcome cache on window, tenant and project', async () => {
    const res = await cachedOutcomeValueRollup({} as never, fakeDb() as unknown as Db, { days: 30, tenantId: 2 }) as unknown as { key: string };
    expect(res.key).toBe('admin:outcome-metrics:30:2:all');
  });
});

describe('project governance', () => {
  it('lists with ISO dates and null-safe tenant name', async () => {
    const at = new Date();
    const out = await listProjectsForGovernance(fakeDb([[{ id: 1, name: 'p', tenantId: 2, governance: null, updatedAt: at, tenantName: null }]]) as unknown as Db);
    expect(out).toEqual([{ id: 1, name: 'p', tenantId: 2, tenantName: null, governance: null, updatedAt: at.toISOString() }]);
  });
  it('update stores null for an absent policy and 404s (null) an unknown project', async () => {
    const db = fakeDb([[{ id: 1, name: 'p', governance: null }]]);
    expect(await updateProjectGovernance(db as unknown as Db, 1, undefined)).toEqual({ id: 1, name: 'p', governance: null });
    expect(db.calls[0]!.payload).toMatchObject({ governance: null });
    expect(await updateProjectGovernance(fakeDb([[]]) as unknown as Db, 9, 'x')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from './connection';
import { mailboxConnections } from './schema';
import { viewByIdInTenant, viewsInTenantById } from './tenantView';

const COLUMNS = { id: mailboxConnections.id, accountEmail: mailboxConnections.accountEmail } as const;
const toView = (row: { id: number; accountEmail: string }) => ({ ...row, label: `#${row.id} ${row.accountEmail}` });

describe('viewByIdInTenant', () => {
  it('selects ONLY the view columns, tenant-scoped, one row, and maps it', async () => {
    const db = fakeDb([[{ id: 3, accountEmail: 'a@x.com' }]]);
    const view = await viewByIdInTenant(db as unknown as Db, mailboxConnections, COLUMNS, 7, 3, toView);

    expect(view).toEqual({ id: 3, accountEmail: 'a@x.com', label: '#3 a@x.com' });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.kind).toBe('select');
    expect(db.calls[0]!.args).toEqual([COLUMNS]);
    expect(db.calls[0]!.chain).toEqual(['from', 'where', 'limit']);
    expect(db.calls[0]!.where).toBeDefined();
  });

  it('is null when the tenant has no such row', async () => {
    const db = fakeDb([[]]);
    expect(await viewByIdInTenant(db as unknown as Db, mailboxConnections, COLUMNS, 7, 99, toView)).toBeNull();
  });
});

describe('viewsInTenantById', () => {
  it('selects ONLY the view columns, tenant-scoped, ordered by id, and maps every row', async () => {
    const db = fakeDb([[{ id: 1, accountEmail: 'a@x.com' }, { id: 2, accountEmail: 'b@x.com' }]]);
    const views = await viewsInTenantById(db as unknown as Db, mailboxConnections, COLUMNS, 7, toView);

    expect(views.map((v) => v.label)).toEqual(['#1 a@x.com', '#2 b@x.com']);
    expect(db.calls[0]!.args).toEqual([COLUMNS]);
    expect(db.calls[0]!.chain).toEqual(['from', 'where', 'orderBy']);
    expect(db.calls[0]!.orderBy).toHaveLength(1);
  });

  it('is empty when the tenant has none', async () => {
    const db = fakeDb([[]]);
    expect(await viewsInTenantById(db as unknown as Db, mailboxConnections, COLUMNS, 7, toView)).toEqual([]);
  });
});

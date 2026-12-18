/**
 * `siteHostsOf` — the hosts a tenant's sites are served on, read before a project delete so the
 * cascade can drop their lookups even when the FK has already taken the site rows.
 */
import { describe, expect, it } from 'vitest';
import { fakeDb, whereColumns } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { projectSites } from '../../infrastructure/database/schema';
import { siteHostsOf, SITE_HOST_COLUMNS } from './siteHosting';

describe('siteHostsOf', () => {
  it('reads the host columns of the given projects, tenant-scoped', async () => {
    const db = fakeDb([[{ subdomain: 'a', customDomain: null }]]);
    expect(await siteHostsOf(db as unknown as Db, 3, [5])).toEqual([{ subdomain: 'a', customDomain: null }]);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]!.args[0]).toBe(SITE_HOST_COLUMNS);
    expect(db.calls[0]!.chain).toEqual(['from', 'where']);
    expect(whereColumns(db.calls[0]!.where)).toEqual(expect.arrayContaining(['tenant_id', 'project_id']));
  });

  it('reads every site of the tenant when no ids are given', async () => {
    const db = fakeDb([[{ subdomain: 'a', customDomain: null }, { subdomain: 'b', customDomain: 'b.example.com' }]]);
    expect(await siteHostsOf(db as unknown as Db, 3)).toHaveLength(2);
    const columns = whereColumns(db.calls[0]!.where);
    expect(columns).toContain('tenant_id');
    expect(columns).not.toContain('project_id');
  });

  it('issues no statement for an empty id list', async () => {
    const db = fakeDb();
    expect(await siteHostsOf(db as unknown as Db, 3, [])).toEqual([]);
    expect(db.calls).toHaveLength(0);
  });

  it('chunks a long id list so no statement builds an unbounded IN', async () => {
    const ids = Array.from({ length: 1500 }, (_, i) => i + 1);
    const db = fakeDb([[{ subdomain: 'x', customDomain: null }], [{ subdomain: 'y', customDomain: null }]]);
    expect(await siteHostsOf(db as unknown as Db, 3, ids)).toEqual([
      { subdomain: 'x', customDomain: null },
      { subdomain: 'y', customDomain: null },
    ]);
    expect(db.calls).toHaveLength(2);
    expect(SITE_HOST_COLUMNS.subdomain).toBe(projectSites.subdomain);
  });
});

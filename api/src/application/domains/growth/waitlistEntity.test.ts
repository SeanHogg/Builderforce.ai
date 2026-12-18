/**
 * HOST-G016 — `waitlist_entries` is NOT a generic growth entity.
 *
 * The table carries the platform's `platform:` demand rows next to each tenant's
 * own product waitlists. Through the generic surface (`/api/domains/growth/entities/…`)
 * any member could create, edit, re-key, delete or browse those platform rows, so the
 * entity is `restricted`: every generic read and write refuses BEFORE the database is
 * touched. Tenant waitlists stay reachable through the waitlist service, which
 * excludes the platform namespace.
 */
import { describe, expect, it } from 'vitest';
import { entitiesForScope, findEntity } from '../entityCatalog';
import {
  archiveRow,
  createRow,
  describeScope,
  getRow,
  listRows,
  requireEntity,
  updateRow,
} from '../EntityService';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

/** A database that fails the test if a refusal path reaches it. */
const noDb = new Proxy(
  {},
  {
    get() {
      throw new Error('the database was touched on a path that must refuse first');
    },
  },
) as unknown as Db;

const env = {} as Env;
const TENANT = 7;
const NAME = 'waitlist_entries';

describe('regression: waitlist_entries is closed on the generic entity surface (HOST-G016)', () => {
  it('is registered, but neither readable nor writable', () => {
    const def = findEntity('growth', NAME);
    expect(def).not.toBeNull();
    expect(def!.readable).toBe(false);
    expect(def!.writable).toBe(false);
  });

  it('is not offered to the generic browser or counted', () => {
    expect(entitiesForScope('growth').filter((d) => d.readable).map((d) => d.name)).not.toContain(NAME);
    const described = describeScope('growth').find((e) => e.name === NAME);
    if (described) expect(described.readable).toBe(false);
  });

  it('regression: refuses create, update and delete before the database is touched', async () => {
    const def = requireEntity('growth', NAME);
    await expect(createRow(noDb, env, TENANT, def, { list_key: 'platform:custom-domain', email: 'a@b.co' }))
      .rejects.toMatchObject({ status: 403 });
    await expect(updateRow(noDb, env, TENANT, def, '1', { list_key: 'beta' }))
      .rejects.toMatchObject({ status: 403 });
    await expect(archiveRow(noDb, env, TENANT, def, '1')).rejects.toMatchObject({ status: 403 });
  });

  it('regression: refuses list and get before the database is touched', async () => {
    const def = requireEntity('growth', NAME);
    await expect(listRows(noDb, env, TENANT, def)).rejects.toMatchObject({ status: 403 });
    await expect(getRow(noDb, env, TENANT, def, '1')).rejects.toMatchObject({ status: 403 });
  });
});

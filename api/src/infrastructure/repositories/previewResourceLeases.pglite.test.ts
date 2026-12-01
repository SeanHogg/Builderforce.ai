import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';

const migration = new URL('../../../migrations/1372_preview_resource_leases.sql', import.meta.url);
const reserve = 'SELECT outcome FROM preview_reserve_resources($1,$2,$3,$4,$5,$6,$7,$8,$9)';
const quota = [1000, 512, 7200, 100];

describe('preview environment resource admission', () => {
  it('admits to the ceiling, isolates tenants, fences recovery, and retains acknowledged writes', async () => {
    let db = new PGlite();
    try {
      await db.exec(await readFile(migration, 'utf8'));
      await db.exec('UPDATE preview_resource_limits SET cpu_millis=1000,memory_mib=512,wall_seconds=7200,storage_mib=100 WHERE tenant_id=-1');
      const id = randomUUID(), owner = randomUUID(), replacement = randomUUID();
      const grant = async (tenant: number, lease: string, holder: string, prior: string | null = null, units = quota) =>
        (await db.query<{ outcome: string }>(reserve, [tenant, 10, lease, holder, prior, ...units])).rows[0]!.outcome;
      const contenders = [id, randomUUID()];
      const results = await Promise.all(contenders.map((lease) => grant(1, lease, owner)));
      expect(results.sort()).toEqual(['admitted', 'quota']);
      const won = (await db.query<{ lease_id: string }>('SELECT lease_id FROM preview_resource_leases WHERE tenant_id=1')).rows[0]!.lease_id;
      expect(await grant(1, won, owner)).toBe('admitted');
      expect(await grant(2, won, replacement, owner)).toBe('unavailable');
      expect(await grant(2, randomUUID(), randomUUID())).toBe('admitted');
      // Re-open a separate database engine with the durable transaction image.
      const checkpoint = await db.dumpDataDir();
      await db.close();
      db = new PGlite({ loadDataDir: checkpoint });
      expect(await grant(1, won, replacement, owner)).toBe('admitted');
      const release = (holder: string) => db.query('UPDATE preview_resource_leases SET released=true WHERE tenant_id=1 AND project_id=10 AND lease_id=$1 AND owner_id=$2 AND NOT released', [won, holder]);
      expect((await release(owner)).affectedRows).toBe(0);
      expect(await grant(1, randomUUID(), randomUUID())).toBe('quota');
      expect((await release(replacement)).affectedRows).toBe(1);
      expect((await release(replacement)).affectedRows).toBe(0);
      expect(await grant(1, randomUUID(), randomUUID())).toBe('admitted');
      expect((await db.query('SELECT count(*)::int AS n FROM preview_resource_leases WHERE tenant_id=2 AND NOT released')).rows).toEqual([{ n: 1 }]);
      for (let i = 0; i < quota.length; ++i) {
        const excess = [...quota];
        excess[i] = quota[i]! + 1;
        expect(await grant(3, randomUUID(), randomUUID(), null, excess)).toBe('quota');
      }
    } finally {
      if (!db.closed) await db.close();
    }
  }, 300_000);
});

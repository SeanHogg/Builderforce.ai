/**
 * `deleteInTenant` / `deleteInTenantOrThrow` take the table's OWN `id` column, not
 * any column. The `@ts-expect-error` lines are the regression: `check:types` fails
 * if a foreign or non-key column ever type-checks again. The calls sit in a
 * function that is never invoked, so no database is touched.
 */
import { describe, expect, it } from 'vitest';
import type { Db } from './connection';
import { deleteInTenant } from './tenantScope';
import { deleteInTenantOrThrow } from './tenantQueries';
import { freelancerInvoices, timecards } from './schema';

function typeOnlyCalls(db: Db): void {
  void deleteInTenant(db, timecards, 6, timecards.id, 9);
  // @ts-expect-error a non-key column of the same table is refused
  void deleteInTenant(db, timecards, 6, timecards.tenantId, 9);
  // @ts-expect-error another table's id column is refused
  void deleteInTenant(db, timecards, 6, freelancerInvoices.id, 9);
  // @ts-expect-error the same rule holds on the throwing variant
  void deleteInTenantOrThrow(db, timecards, 6, timecards.tenantId, 9, () => new Error('nope'));
}

describe('deleteInTenant id column', () => {
  it('regression: only the table\'s own id column type-checks', () => {
    expect(typeof typeOnlyCalls).toBe('function');
  });
});

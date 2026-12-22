import { expect, it, vi } from 'vitest';
import { fakeDb, whereColumns } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { brandKits, riIcps } from '../../infrastructure/database/schema';
import { setDefaultBrandKit } from '../marketing/contentStudio';
import { setDefaultIcp } from '../sales/revenueIntelligence';

it.each([
  { name: 'brand kit', write: setDefaultBrandKit, table: brandKits },
  { name: 'ICP', write: setDefaultIcp, table: riIcps },
])('clears and selects the tenant default $name on the same transaction handle', async ({ write, table }) => {
  const row = { id: 7, tenantId: 42, isDefault: true };
  const tx = fakeDb([[], [row]]);
  const transaction = vi.fn(tx.transaction);
  const db = { transaction } as unknown as Db;

  expect(await write(db, 42, 7)).toEqual(row);
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(tx.calls).toHaveLength(2);
  for (const call of tx.calls) {
    expect(call.kind).toBe('update');
    expect(call.args[0]).toBe(table);
  }
  const [clear, select] = tx.calls;
  expect(clear!.payload).toMatchObject({ isDefault: false });
  expect(whereColumns(clear!.where).sort()).toEqual(['is_default', 'tenant_id']);
  expect(select!.payload).toMatchObject({ isDefault: true });
  expect(whereColumns(select!.where).sort()).toEqual(['id', 'tenant_id']);
});

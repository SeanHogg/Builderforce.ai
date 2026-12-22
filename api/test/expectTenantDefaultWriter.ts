import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect } from 'vitest';

export function expectTenantDefaultWriter(writer: string, table: 'brandKits' | 'riIcps') {
  expect(writer).toContain(`replaceDefault(db, ${table}, tenantId, id)`);
  const shared = readFileSync(resolve(__dirname, '../src/application/shared/tenantDefault.ts'), 'utf8');
  expect(shared).toContain('inTransaction(db');
  expect(shared).toContain('.set({ isDefault: false');
  expect(shared).toContain('scopedToTenant(table, tenantId, eq(table.isDefault, true))');
  expect(shared).toContain('.set({ isDefault: true');
  expect(shared).toContain('scopedToTenant(table, tenantId, eq(table.id, id))');
}

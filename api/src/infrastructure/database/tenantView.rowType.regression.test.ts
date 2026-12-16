/**
 * The view mapper's row type is DERIVED from the selected columns (no caller-chosen
 * `Row` asserted onto the result). The `@ts-expect-error` lines are the regression:
 * `check:types` fails if a mapper may again ask for a column the view never
 * selected. The calls sit in a function that is never invoked.
 */
import { describe, expect, it } from 'vitest';
import type { Db } from './connection';
import { mailboxConnections } from './schema';
import { viewByIdInTenant, viewsInTenantById, type ViewRow } from './tenantView';

const COLUMNS = { id: mailboxConnections.id, accountEmail: mailboxConnections.accountEmail } as const;

function typeOnlyCalls(db: Db): void {
  const row: ViewRow<typeof COLUMNS> = { id: 1, accountEmail: 'a@x.com' };
  void row;
  void viewByIdInTenant(db, mailboxConnections, COLUMNS, 7, 3, (r) => r.accountEmail);
  // @ts-expect-error the sealed token column is not in the view, so the mapper cannot read it
  void viewByIdInTenant(db, mailboxConnections, COLUMNS, 7, 3, (r) => r.tokenEnc);
  // @ts-expect-error a mapper typed for an unselected column is refused
  void viewsInTenantById(db, mailboxConnections, COLUMNS, 7, (r: { id: number; tokenEnc: string }) => r.tokenEnc);
}

describe('tenantView row type', () => {
  it('regression: the mapper input is derived from the selected columns', () => {
    expect(typeof typeOnlyCalls).toBe('function');
  });
});

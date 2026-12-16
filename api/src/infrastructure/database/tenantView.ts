/**
 * Tenant-scoped rows PROJECTED onto a view's columns: one by id, or all by id.
 *
 * {@link firstInTenantAs} reads the whole row, which is wrong for a table that
 * carries a secret beside its view: a view mapper that spreads its row would hand
 * the sealed blob straight back to the caller. Here the SELECT itself names only
 * the view's columns, so the secret is never read at all, and the tenant
 * predicate is applied here, so a caller cannot omit it.
 */

import { asc, eq } from 'drizzle-orm';
import type { PgColumn, PgTable, SelectedFields } from 'drizzle-orm/pg-core';
import type { SelectResultFields } from 'drizzle-orm/query-builders/select.types';
import type { Db } from './connection';
import { scopedToTenant, type TenantOwnedTable } from './tenantScope';

/**
 * The row a projection onto `C` yields — DERIVED from the columns, so the mapper
 * is typed by exactly what was selected: a mapper cannot name (or spread) a
 * column the view did not select, and a column added to the view shows up in the
 * mapper's input type instead of being asserted into it.
 */
export type ViewRow<C extends SelectedFields> = SelectResultFields<C>;

/**
 * drizzle types a projection's rows through a conditional on the selection, which
 * TypeScript cannot resolve while `C` is still generic. The rows ARE
 * `SelectResultFields<C>` (a single-table partial select, every column not-null
 * joined); this is the one place that says so, so the public signatures stay
 * derived from `columns` rather than from a caller-chosen `Row`.
 */
function asViewRows<C extends SelectedFields>(rows: readonly unknown[]): ViewRow<C>[] {
  return rows as ViewRow<C>[];
}

/**
 * The selection handed to drizzle, widened from the generic `C`: with `C` unresolved, drizzle's builder types (its
 * `PgSelectWithout` conditional) cannot be awaited to rows. The rows are re-typed by {@link asViewRows}.
 */
const selection = (columns: SelectedFields): SelectedFields => columns;

/**
 * `select(columns).from(table).where(tenant AND id).limit(1)`, mapped through
 * `toView`, or `null` when the tenant has no such row.
 */
export async function viewByIdInTenant<C extends SelectedFields, View>(
  db: Db,
  table: TenantOwnedTable & PgTable & { id: PgColumn },
  columns: C,
  tenantId: number,
  id: number | string,
  toView: (row: ViewRow<C>) => View,
): Promise<View | null> {
  const found = asViewRows<C>(
    await db
      .select(selection(columns))
      .from(table)
      .where(scopedToTenant(table, tenantId, eq(table.id, id)))
      .limit(1),
  );
  const [first] = found;
  return first === undefined ? null : toView(first);
}

/** Every row of the tenant, projected onto the view's columns, oldest id first, each mapped through `toView`. */
export async function viewsInTenantById<C extends SelectedFields, View>(
  db: Db,
  table: TenantOwnedTable & PgTable & { id: PgColumn },
  columns: C,
  tenantId: number,
  toView: (row: ViewRow<C>) => View,
): Promise<View[]> {
  const rows = asViewRows<C>(
    await db.select(selection(columns)).from(table).where(scopedToTenant(table, tenantId)).orderBy(asc(table.id)),
  );
  return rows.map((row) => toView(row));
}

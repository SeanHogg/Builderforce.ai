/**
 * A split column reads another column's catalog cells (`CompetitorCol.cellsFrom`),
 * so a vendor that left a joint column (Windsurf, from "Cursor / Windsurf") has
 * its capability row without a second copy of the text.
 */
import type { CompetitorCol } from './compare';

interface RowWithValues {
  values: Record<string, string>;
}

/** Every row of `categories` with the shared columns' cells filled in from their source column. */
export function withSharedCells<R extends RowWithValues, C extends { rows: R[] }>(
  categories: C[],
  columns: readonly CompetitorCol[],
): C[] {
  const shared = columns.filter((column) => column.cellsFrom);
  if (!shared.length) return categories;
  return categories.map((category) => ({
    ...category,
    rows: (category.rows ?? []).map((row) => ({
      ...row,
      values: {
        ...row.values,
        ...Object.fromEntries(shared.map((column) => [column.key, row.values[column.cellsFrom!]])),
      },
    })),
  }));
}

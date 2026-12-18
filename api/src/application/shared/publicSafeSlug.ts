/**
 * The public-slug policy every marketplace catalog shares.
 *
 * A catalog row (a prompt, a persona) carries a slug that only has to be unique among
 * its PUBLIC rows: the tables enforce that with a partial unique index on
 * `(slug) WHERE visibility = 'public'`. Publishing therefore keeps the requested slug
 * when no OTHER public row holds it, and otherwise appends a short, stable suffix.
 *
 * The suffix is the row's own id (dashes stripped, first 6 chars) when re-publishing an
 * existing row, so a row that is published, unpublished and republished lands on the
 * same slug, and a timestamp when the row does not exist yet.
 *
 * Each catalog still owns its table; the policy arrives with it as {@link PublicSlugTable}.
 */

import { and, eq, ne } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';

export interface PublicSlugTable {
  /** The catalog table whose public rows share one slug namespace. */
  table: PgTable;
  /** The row id column (a uuid string). */
  idColumn: PgColumn;
  /** The slug column. */
  slugColumn: PgColumn;
  /** The visibility column; `'public'` rows share the namespace. */
  visibilityColumn: PgColumn;
}

/** Length of the de-collision suffix appended to a clashing slug. */
export const PUBLIC_SLUG_SUFFIX_LENGTH = 6;

/**
 * The de-collided variant of `base`: `<base>-<suffix>`, the suffix taken from the
 * row's own id when it has one, else from `now` (the row is being created).
 */
export function decollidedPublicSlug(base: string, excludeId: string | null, now: number = Date.now()): string {
  const suffix = (excludeId ?? `${now}`).replace(/-/g, '').slice(0, PUBLIC_SLUG_SUFFIX_LENGTH);
  return `${base}-${suffix}`;
}

/**
 * Return `base` if no OTHER public row of `spec.table` uses it, else a de-collided
 * variant. `excludeId` lets a row keep its own slug when re-publishing.
 */
export async function publicSafeSlug(
  db: Db,
  spec: PublicSlugTable,
  base: string,
  excludeId: string | null,
): Promise<string> {
  const conds = [eq(spec.slugColumn, base), eq(spec.visibilityColumn, 'public')];
  if (excludeId) conds.push(ne(spec.idColumn, excludeId));
  const [clash] = await db.select({ id: spec.idColumn }).from(spec.table).where(and(...conds));
  if (!clash) return base;
  return decollidedPublicSlug(base, excludeId);
}

/**
 * The built-in tool SEGMENT-SCOPE primitives.
 *
 * Most workspace tables carry `tenant_id` + `segment_id`; a tool may only read or change a row
 * whose pair matches the caller's. Every such tool used to repeat the three-way predicate, the
 * `resolveSegment` call, the select-and-throw-when-absent step and the update-and-throw-when-absent
 * step. They live here once, so the scope rule cannot be forgotten in one tool.
 */

import { and, eq, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { resolveSegment } from '../../infrastructure/auth/segmentResolver';
import type { BuiltinCtx } from './builtinToolContext';

/** Any table carrying the three scope columns. */
export type SegmentScopedTable = PgTable & { id: AnyPgColumn; tenantId: AnyPgColumn; segmentId: AnyPgColumn };

/** `id` AND the caller's tenant AND `segmentId` — the whole predicate, once. */
export function inSegment(table: SegmentScopedTable, ctx: BuiltinCtx, segmentId: string, id: string): SQL {
  return and(eq(table.id, id), eq(table.tenantId, ctx.tenantId), eq(table.segmentId, segmentId)) as SQL;
}

/** The row `id` in the caller's segment, with the resolved segment id — or `Error('<label> not found')`. */
export async function requireSegmentRow<T extends SegmentScopedTable>(
  ctx: BuiltinCtx,
  table: T,
  id: string,
  label: string,
): Promise<{ row: T['$inferSelect']; seg: string }> {
  const seg = await resolveSegment(ctx.db, ctx.tenantId);
  // Queried through the non-generic bound: drizzle's builder types cannot resolve an open `T`.
  const scoped: SegmentScopedTable = table;
  const [row] = await ctx.db.select().from(scoped).where(inSegment(scoped, ctx, seg, id)).limit(1);
  if (!row) throw new Error(`${label} not found`);
  return { row: row as T['$inferSelect'], seg };
}

/** Apply `patch` to the row `id` in segment `seg` and return it — or `Error('<label> not found')`. */
export async function updateSegmentRow<T extends SegmentScopedTable>(
  ctx: BuiltinCtx,
  table: T,
  seg: string,
  id: string,
  patch: Record<string, unknown>,
  label: string,
): Promise<T['$inferSelect']> {
  // `patch` is built from validated tool args against this table's own columns; the generic
  // table type cannot express that, so the set-source is widened here and nowhere else.
  const scoped: SegmentScopedTable = table;
  const [row] = await ctx.db.update(scoped).set(patch as never).where(inSegment(scoped, ctx, seg, id)).returning();
  if (!row) throw new Error(`${label} not found`);
  return row as T['$inferSelect'];
}

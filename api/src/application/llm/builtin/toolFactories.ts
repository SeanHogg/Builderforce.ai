/**
 * The built-in catalog's row FACTORIES.
 *
 * Three row shapes repeated across the CATALOG until each was a copy of the last: a tool that
 * first resolves the caller's segment, a one-line table delete, and a tool that only replays an
 * existing HTTP route. Each factory returns the plain {@link BuiltinTool} row the catalog already
 * holds, so advertising, dispatch and the tool-name order are unchanged — only the repeated
 * preamble lives here once.
 */

import { and, eq } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { inSegment, type SegmentScopedTable } from '../builtinSegmentScope';
import { replayRoute, type BuiltinCtx, type BuiltinTool } from '../builtinToolContext';
import { obj, S, str, type Json } from '../builtinToolSchema';

/** A catalog row whose `run` receives the caller's resolved segment id as its third argument. */
export interface SegmentToolDef extends Omit<BuiltinTool, 'run'> {
  run: (ctx: BuiltinCtx, args: Json, seg: string) => Promise<unknown>;
}

/**
 * A row that resolves `resolveSegment(ctx.db, ctx.tenantId)` BEFORE anything else in its body — the
 * preamble `const seg = await resolveSegment(ctx.db, ctx.tenantId);` every segment-scoped tool began with.
 */
export function segmentTool(def: SegmentToolDef): BuiltinTool {
  const { run, ...row } = def;
  return { ...row, run: async (ctx, args) => run(ctx, args, await resolveSegment(ctx.db, ctx.tenantId)) };
}

/** A table carrying `id` and `tenant_id` (no segment column). */
export type TenantScopedTable = PgTable & { id: AnyPgColumn; tenantId: AnyPgColumn };

interface DeleteToolBase {
  tool: string;
  description: string;
  parameters?: Json;
  /** The argument naming the row to delete (default `id`). */
  idKey?: string;
  /** Runs after the delete, whether or not a row matched (cache invalidation). */
  after?: (ctx: BuiltinCtx) => Promise<unknown>;
}

export type DeleteToolDef = DeleteToolBase & (
  /** Segment-scoped (default): the row must match the caller's tenant AND segment. */
  | { scope?: 'segment'; table: SegmentScopedTable }
  /** Tenant-scoped: the table has no segment column. */
  | { scope: 'tenant'; table: TenantScopedTable }
);

/**
 * A one-line table delete: `{ deleted: <id> }` when a row of the caller's scope was removed, else
 * `{ deleted: null }`. The parameters are the single required id argument.
 */
export function deleteTool(def: DeleteToolDef): BuiltinTool {
  const idKey = def.idKey ?? 'id';
  return {
    tool: def.tool,
    mutates: true,
    description: def.description,
    parameters: def.parameters ?? obj({ [idKey]: S }, [idKey]),
    run: async (ctx, args) => {
      const id = str(args[idKey]);
      const scope = def.scope === 'tenant'
        ? and(eq(def.table.id, id), eq(def.table.tenantId, ctx.tenantId))
        : inSegment(def.table, ctx, await resolveSegment(ctx.db, ctx.tenantId), id);
      const rows = await ctx.db.delete(def.table).where(scope).returning({ id: def.table.id });
      await def.after?.(ctx);
      return { deleted: rows.length > 0 ? id : null };
    },
  };
}

type RouteMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** A catalog row that only replays an existing HTTP route under the caller's identity. */
export interface RouteReplayToolDef extends Omit<BuiltinTool, 'run'> {
  method: RouteMethod;
  /** The route path — a literal, or built from the tool's arguments (and the caller's context). */
  path: string | ((args: Json, ctx: BuiltinCtx) => string);
  /** The JSON body, built from the tool's arguments (and the caller's context); omitted for none. */
  body?: (args: Json, ctx: BuiltinCtx) => Json;
}

export function routeReplayTool(def: RouteReplayToolDef): BuiltinTool {
  const { method, path, body, ...row } = def;
  return {
    ...row,
    run: (ctx, args) => replayRoute(ctx, method, typeof path === 'function' ? path(args, ctx) : path, body?.(args, ctx)),
  };
}

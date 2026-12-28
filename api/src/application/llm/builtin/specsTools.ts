import { specsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * specs built-in tools — the `specs` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc } from 'drizzle-orm';
import { clampLimit, LIST_MAX_LIMIT } from '../listProjection';
import { workflows, specs } from '../../../infrastructure/database/schema';
import { publicSpecImportResult, SpecImportError } from '../../prd/importSpec';
import { deleteSpec, getSpec, importSpec, listSpecs } from '../../prd/specStore';
import { str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { listEnvelope, compactRow, WORKFLOW_LIST_FIELDS, SPEC_LIST_FIELDS } from './shared';

export const SPECS_TOOLS: BuiltinTool[] = [
  // ---- Workflows (read) — tenant-scoped direct queries [1296] ----
  { ...definitions['workflows.list'], run: async (ctx, a) => { const rows = await ctx.db.select().from(workflows).where(eq(workflows.tenantId, ctx.tenantId)).orderBy(desc(workflows.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('workflows', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, WORKFLOW_LIST_FIELDS, 'description')), clampLimit(a.limit)); } },
  { ...definitions['workflows.get'], run: async (ctx, a) => (await ctx.db.select().from(workflows).where(and(eq(workflows.id, str(a.id)), eq(workflows.tenantId, ctx.tenantId))).limit(1))[0] ?? null },

  // ---- Specs / PRDs (read) ----
  { ...definitions['specs.list'], run: async (ctx, a) => { const rows = await listSpecs(ctx.db, ctx.tenantId, { projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null, limit: LIST_MAX_LIMIT }); return listEnvelope('specs', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, SPEC_LIST_FIELDS, 'prd', 'prdSnippet')), clampLimit(a.limit)); } },
  { ...definitions['specs.get'], run: async (ctx, a) => getSpec(ctx.db, ctx.tenantId, str(a.id)) },
  {
    ...definitions['specs.create'],
    run: async (ctx, a) => {
      const goal = str(a.goal).trim();
      if (!goal) throw new Error('goal is required');
      if (a.projectId != null) await ctx.projects.getProject(idArg(a.projectId, 'projectId'), ctx.tenantId); // tenant-ownership guard (no cross-tenant attach)
      const [row] = await ctx.db.insert(specs).values({
        id: crypto.randomUUID(),
        tenantId: ctx.tenantId,
        goal,
        projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null,
        prd: a.prd != null ? str(a.prd) : null,
      }).returning();
      return row;
    },
  },
  {
    ...definitions['specs.import'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('Importing a spec requires the platform environment (board credentials cannot be decrypted without it).');
      try {
        const result = await importSpec(ctx.db, ctx.env, {
          tenantId: ctx.tenantId,
          projectId: idArg(a.projectId, 'projectId'),
          externalId: str(a.externalId),
          provider: a.provider != null ? str(a.provider) : null,
          connectionId: a.connectionId != null ? str(a.connectionId) : null,
          taskId: a.taskId != null ? idArg(a.taskId, 'taskId') : null,
        });
        return publicSpecImportResult(result.spec, { created: result.created, linkedTaskId: result.linkedTaskId });
      } catch (err) {
        if (err instanceof SpecImportError) throw new Error(err.message);
        throw err;
      }
    },
  },
  { ...definitions['specs.delete'], run: async (ctx, a) => ({ deleted: (await deleteSpec(ctx.db, ctx.tenantId, str(a.id))) ? str(a.id) : null }) },
];

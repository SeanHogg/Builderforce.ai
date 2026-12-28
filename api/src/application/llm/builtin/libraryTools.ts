import { libraryTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * library built-in tools — the `library` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { eq, desc } from 'drizzle-orm';
import { clampLimit, LIST_MAX_LIMIT } from '../listProjection';
import { promptLibraryEntries, approvalRules, boards, cronJobs, ideAgents } from '../../../infrastructure/database/schema';
import { num, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { deleteTool } from './toolFactories';
import { listEnvelope, compactRow, PROMPT_LIST_FIELDS } from './shared';

export const LIBRARY_TOOLS: BuiltinTool[] = [
  // ---- Prompt library (read) ----
  { ...definitions['prompts.list'], run: async (ctx, a) => { const rows = await ctx.db.select().from(promptLibraryEntries).where(eq(promptLibraryEntries.tenantId, ctx.tenantId)).orderBy(desc(promptLibraryEntries.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('prompts', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, PROMPT_LIST_FIELDS, 'description')), clampLimit(a.limit)); } },

  // ---- Approval rules (CRUD — simple single-table domain, segment_id auto-filled by the 0056 trigger) ----
  { ...definitions['approvals.list'], run: (ctx) => ctx.db.select().from(approvalRules).where(eq(approvalRules.tenantId, ctx.tenantId)).limit(200) },
  {
    ...definitions['approvals.create'],
    run: async (ctx, a) => {
      const name = str(a.name).trim();
      if (!name) throw new Error('name is required');
      const [row] = await ctx.db.insert(approvalRules).values({
        tenantId: ctx.tenantId,
        name,
        actionType: a.actionType != null ? str(a.actionType) : null,
        maxEstimatedCost: a.maxEstimatedCost != null ? num(a.maxEstimatedCost) : null,
        maxFilesChanged: a.maxFilesChanged != null ? num(a.maxFilesChanged) : null,
        ...(typeof a.isEnabled === 'boolean' ? { isEnabled: a.isEnabled } : {}),
      }).returning();
      return row;
    },
  },
  deleteTool({ ...definitions['approvals.delete'], table: approvalRules, scope: 'tenant' }),

  // ---- Workforce / cloud agents (read) — same source as cloud_agents.list_mine ----
  { ...definitions['agents.list'], run: (ctx) => ctx.db.select().from(ideAgents).where(eq(ideAgents.tenantId, ctx.tenantId)).orderBy(desc(ideAgents.createdAt)).limit(200) },

  // ---- Boards (read) ----
  { ...definitions['boards.list'], run: (ctx) => ctx.db.select().from(boards).where(eq(boards.tenantId, ctx.tenantId)).limit(200) },

  // ---- Cron jobs (read) ----
  { ...definitions['cron.list'], run: (ctx) => ctx.db.select().from(cronJobs).where(eq(cronJobs.tenantId, ctx.tenantId)).limit(200) },
];

/**
 * library built-in tools — the `library` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { eq, desc } from 'drizzle-orm';
import { clampLimit, LIST_MAX_LIMIT } from '../listProjection';
import { promptLibraryEntries, approvalRules, boards, cronJobs, ideAgents } from '../../../infrastructure/database/schema';
import { B, N, num, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { deleteTool } from './toolFactories';
import { listEnvelope, compactRow, PROMPT_LIST_FIELDS } from './shared';

export const LIBRARY_TOOLS: BuiltinTool[] = [
  // ---- Prompt library (read) ----
  { tool: 'prompts.list', mutates: false, description: 'List prompt-library entries (compact: id/slug/title/category/visibility/author/version/usage + snippet; the prompt body lives in versions), capped by limit (default 50, max 200).', parameters: obj({ limit: N }), run: async (ctx, a) => { const rows = await ctx.db.select().from(promptLibraryEntries).where(eq(promptLibraryEntries.tenantId, ctx.tenantId)).orderBy(desc(promptLibraryEntries.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('prompts', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, PROMPT_LIST_FIELDS, 'description')), clampLimit(a.limit)); } },

  // ---- Approval rules (CRUD — simple single-table domain, segment_id auto-filled by the 0056 trigger) ----
  { tool: 'approvals.list', mutates: false, description: 'List the workspace approval rules.', parameters: obj({}), run: (ctx) => ctx.db.select().from(approvalRules).where(eq(approvalRules.tenantId, ctx.tenantId)).limit(200) },
  {
    tool: 'approvals.create', mutates: true,
    description: 'Create an approval rule. Auto-approve when estimated cost / files-changed are at or below the given caps; null = ignore that cap.',
    parameters: obj({ name: S, actionType: S, maxEstimatedCost: N, maxFilesChanged: N, isEnabled: B }, ['name']),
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
  deleteTool({ tool: 'approvals.delete', description: 'Delete an approval rule by id.', table: approvalRules, scope: 'tenant' }),

  // ---- Workforce / cloud agents (read) — same source as cloud_agents.list_mine ----
  { tool: 'agents.list', mutates: false, description: 'List registered agents in the workspace.', parameters: obj({}), run: (ctx) => ctx.db.select().from(ideAgents).where(eq(ideAgents.tenantId, ctx.tenantId)).orderBy(desc(ideAgents.createdAt)).limit(200) },

  // ---- Boards (read) ----
  { tool: 'boards.list', mutates: false, description: 'List project boards in the workspace.', parameters: obj({}), run: (ctx) => ctx.db.select().from(boards).where(eq(boards.tenantId, ctx.tenantId)).limit(200) },

  // ---- Cron jobs (read) ----
  { tool: 'cron.list', mutates: false, description: 'List scheduled cron jobs in the workspace.', parameters: obj({}), run: (ctx) => ctx.db.select().from(cronJobs).where(eq(cronJobs.tenantId, ctx.tenantId)).limit(200) },
];

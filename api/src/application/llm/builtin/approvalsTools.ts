/**
 * approvals built-in tools — the `approvals` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { isApprovalVisibleTo, isSelfOwnedApproval } from '../../../domain/approval/selfOwned';
import { and, eq, desc, getTableColumns } from 'drizzle-orm';
import { clampLimit } from '../listProjection';
import { promptLibraryEntries, promptLibraryVersions, approvals } from '../../../infrastructure/database/schema';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { bumpExecutionState } from '../../runtime/executionStateVersion';
import { N, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { patchStr, touchedPatch } from '../builtinToolPatch';
import { updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool } from './toolFactories';

export const APPROVALS_TOOLS: BuiltinTool[] = [
  // ---- Approval requests (human-in-the-loop) — the `approvals` REQUEST table, distinct from the
  //       `approvalRules` table the approvals.list/create/delete tools above read. Segment-scoped. ----
  segmentTool({ tool: 'approvals.get', mutates: false, description: 'Get a pending/decided approval request by id.', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => { const row = (await ctx.db.select().from(approvals).where(and(eq(approvals.id, str(a.id)), eq(approvals.tenantId, ctx.tenantId), eq(approvals.segmentId, seg))).limit(1))[0]; return row && isApprovalVisibleTo(row, ctx.userId) ? row : null; } }),
  segmentTool({
    tool: 'approvals.decide', mutates: true,
    description: 'Approve, reject, or answer an approval request. status: approved|rejected|answered. (Records the decision; does not itself start any downstream run.)',
    parameters: obj({ id: S, status: { type: 'string', enum: ['approved', 'rejected', 'answered'] }, reviewNote: S, responseText: S }, ['id', 'status']),
    run: async (ctx, a, seg) => {
      // A self-owned approval (a step on someone's own desktop) is answered by that person
      // in the approvals queue — never by a tool call, which a model makes.
      const [target] = await ctx.db.select({ actionType: approvals.actionType }).from(approvals).where(and(eq(approvals.id, str(a.id)), eq(approvals.tenantId, ctx.tenantId), eq(approvals.segmentId, seg))).limit(1);
      if (!target) throw new Error('approval not found');
      if (isSelfOwnedApproval(target.actionType)) throw new Error('this approval is answered by its owner in the approvals queue, not by a tool');
      const patch = touchedPatch(a, { reviewNote: patchStr, responseText: patchStr });
      patch.status = str(a.status);
      const row = await updateSegmentRow(ctx, approvals, seg, str(a.id), patch, 'approval');
      // Deciding a run's question clears (or keeps) its "awaiting input" flag everywhere.
      if (row.executionId != null) await bumpExecutionState(ctx.env, ctx.tenantId);
      return row;
    },
  }),

  // ---- Prompt library (write) — promptLibraryEntries is segment-scoped; versions hang off an
  //       entry (FK entryId), so every version op first asserts the parent entry's tenant+segment. ----
  segmentTool({ tool: 'prompts.get', mutates: false, description: 'Get a prompt-library entry by id.', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => { return (await ctx.db.select().from(promptLibraryEntries).where(and(eq(promptLibraryEntries.id, str(a.id)), eq(promptLibraryEntries.tenantId, ctx.tenantId), eq(promptLibraryEntries.segmentId, seg))).limit(1))[0] ?? null; } }),
  { tool: 'prompts.browse_public', mutates: false, description: 'Browse the public prompt gallery (published prompts across all workspaces).', parameters: obj({ q: S, category: S, limit: N }), run: (ctx, a) => ctx.db.select({ ...getTableColumns(promptLibraryEntries), tenantId: promptLibraryEntries.tenantId }).from(promptLibraryEntries).where(eq(promptLibraryEntries.visibility, 'public')).orderBy(desc(promptLibraryEntries.starCount)).limit(clampLimit(a.limit)) },
  {
    tool: 'prompts.create', mutates: true,
    description: 'Create a prompt template (title + body). visibility: private|tenant|public.',
    parameters: obj({ title: S, body: S, description: S, category: S, visibility: { type: 'string', enum: ['private', 'tenant', 'public'] } }, ['title', 'body']),
    run: async (ctx, a) => {
      const title = str(a.title).trim(); if (!title) throw new Error('title is required');
      const body = str(a.body); if (!body) throw new Error('body is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 200) || 'prompt'}-${crypto.randomUUID().slice(0, 8)}`;
      const [entry] = await ctx.db.insert(promptLibraryEntries).values({
        tenantId: ctx.tenantId, segmentId: seg, slug, title,
        description: a.description != null ? str(a.description) : null,
        category: a.category != null ? str(a.category) : null,
        ...(a.visibility != null ? { visibility: str(a.visibility) } : {}),
      }).returning();
      if (!entry) throw new Error('failed to create prompt');
      await ctx.db.insert(promptLibraryVersions).values({ entryId: entry.id, version: 1, body }).returning();
      return entry;
    },
  },
  segmentTool({
    tool: 'prompts.update', mutates: true,
    description: "Update a prompt entry's metadata (title/description/category/visibility).",
    parameters: obj({ id: S, title: S, description: S, category: S, visibility: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { title: patchStr, description: patchStr, category: patchStr, visibility: patchStr });
      return updateSegmentRow(ctx, promptLibraryEntries, seg, str(a.id), patch, 'prompt');
    },
  }),
  {
    tool: 'prompts.add_version', mutates: true,
    description: 'Add a new version (body) to a prompt entry and make it current.',
    parameters: obj({ id: S, body: S, notes: S }, ['id', 'body']),
    run: async (ctx, a) => {
      const body = str(a.body); if (!body) throw new Error('body is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [entry] = await ctx.db.select().from(promptLibraryEntries).where(and(eq(promptLibraryEntries.id, str(a.id)), eq(promptLibraryEntries.tenantId, ctx.tenantId), eq(promptLibraryEntries.segmentId, seg))).limit(1);
      if (!entry) throw new Error('prompt not found');
      const nextVersion = (entry.currentVersion ?? 0) + 1;
      const [row] = await ctx.db.insert(promptLibraryVersions).values({ entryId: entry.id, version: nextVersion, body, notes: a.notes != null ? str(a.notes) : null }).returning();
      await ctx.db.update(promptLibraryEntries).set({ currentVersion: nextVersion, updatedAt: new Date() }).where(and(eq(promptLibraryEntries.id, entry.id), eq(promptLibraryEntries.tenantId, ctx.tenantId), eq(promptLibraryEntries.segmentId, seg)));
      return row;
    },
  },
  segmentTool({ tool: 'prompts.remove', mutates: true, description: 'Delete a prompt entry (and its versions).', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => { const [entry] = await ctx.db.select({ id: promptLibraryEntries.id }).from(promptLibraryEntries).where(and(eq(promptLibraryEntries.id, str(a.id)), eq(promptLibraryEntries.tenantId, ctx.tenantId), eq(promptLibraryEntries.segmentId, seg))).limit(1); if (!entry) return { deleted: null }; await ctx.db.delete(promptLibraryVersions).where(eq(promptLibraryVersions.entryId, entry.id)); await ctx.db.delete(promptLibraryEntries).where(and(eq(promptLibraryEntries.id, entry.id), eq(promptLibraryEntries.tenantId, ctx.tenantId), eq(promptLibraryEntries.segmentId, seg))); return { deleted: str(a.id) }; } }),
];

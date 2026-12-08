/**
 * roadmap built-in tools — the `roadmap` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc } from 'drizzle-orm';
import { parseTicketStatus, TICKET_STATUS_VALUES } from '@builderforce/agent-loop';
import { roadmapItems } from '../../../infrastructure/database/schema';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { afterRoadmapWrite } from '../../delivery/roadmapWrite';
import { N, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { patchId, patchStr, touchedPatch } from '../builtinToolPatch';
import { updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool } from './toolFactories';
import { dt, roadmapWriteScope, storedRow, storedStatus } from './shared';

export const ROADMAP_TOOLS: BuiltinTool[] = [
  // ---- Product roadmap (roadmap_items — a project/segment-scoped product artifact) ----
  // NOT a planning-spine node: its own uuid-keyed table. A chat can be tied to a roadmap
  // item (chats.link_ticket kind='roadmap'); these tools let the Brain read + create +
  // maintain them. Writes run the SAME post-write step as the /api/product/roadmap route
  // (`afterRoadmapWrite`: its cache keys, and `roadmap.published` on a move into shipped).
  segmentTool({ tool: 'roadmap.list', mutates: false, description: 'List product roadmap items, optionally for one project (pass projectId). The UI groups them by horizon (now / next / later).', parameters: obj({ projectId: N }), run: async (ctx, a, seg) => {
      const conds = [eq(roadmapItems.tenantId, ctx.tenantId), eq(roadmapItems.segmentId, seg)];
      if (a.projectId != null) conds.push(eq(roadmapItems.projectId, idArg(a.projectId, 'projectId')));
      return ctx.db.select().from(roadmapItems).where(and(...conds)).orderBy(desc(roadmapItems.updatedAt)).limit(200);
    } }),
  { tool: 'roadmap.get', mutates: false, description: 'Get one roadmap item by id (uuid).', parameters: obj({ id: S }, ['id']), run: async (ctx, a) => {
      // Segment-scoped like every other roadmap read and write: a tenant's other segments are not this caller's.
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      return (await ctx.db.select().from(roadmapItems).where(and(eq(roadmapItems.id, str(a.id)), eq(roadmapItems.tenantId, ctx.tenantId), eq(roadmapItems.segmentId, seg))).limit(1))[0] ?? null;
    } },
  {
    tool: 'roadmap.create', mutates: true,
    description: 'Create a product roadmap item. title is required; horizon = now|next|later (default now); status defaults to "planned" (set "shipped" to mark it delivered). Optionally attach to a project (projectId) and set theme / priority / targetDate (ISO) / notes.',
    parameters: obj({ title: S, horizon: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.roadmap] }, theme: S, priority: S, targetDate: S, notes: S, projectId: N }, ['title']),
    run: async (ctx, a) => {
      const title = str(a.title).trim(); if (!title) throw new Error('title is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const projectId = a.projectId != null ? idArg(a.projectId, 'projectId') : null;
      if (projectId != null) await ctx.projects.getProject(projectId, ctx.tenantId); // tenant-ownership guard (no cross-tenant attach)
      const [row] = await ctx.db.insert(roadmapItems).values({
        tenantId: ctx.tenantId, segmentId: seg, projectId, title,
        ...(a.horizon != null ? { horizon: str(a.horizon) } : {}),
        ...(a.status !== undefined ? { status: parseTicketStatus('roadmap', a.status) } : {}),
        theme: a.theme != null ? str(a.theme) : null,
        priority: a.priority != null ? str(a.priority) : null,
        targetDate: dt(a.targetDate) ?? null,
        notes: a.notes != null ? str(a.notes) : null,
      }).returning();
      await afterRoadmapWrite(roadmapWriteScope(ctx, seg), null, (row as Record<string, unknown> | undefined) ?? null);
      return row;
    },
  },
  segmentTool({
    tool: 'roadmap.update', mutates: true,
    description: 'Update a roadmap item (title / horizon / status / theme / priority / targetDate / notes / projectId). Set status="shipped" to mark it delivered.',
    parameters: obj({ id: S, title: S, horizon: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.roadmap] }, theme: S, priority: S, targetDate: S, notes: S, projectId: N }, ['id']),
    run: async (ctx, a, seg) => {
      // The before-image: an unchanged status passes through, and the post-write step needs it
      // to tell a transition INTO shipped from a save of an already-shipped item.
      const before = await storedRow(ctx, roadmapItems, str(a.id), seg);
      const patch = touchedPatch(a, { title: patchStr, horizon: patchStr, theme: patchStr, priority: patchStr, notes: patchStr, projectId: patchId });
      if (a.status !== undefined) patch.status = parseTicketStatus('roadmap', a.status, storedStatus(before));
      if (a.targetDate != null) patch.targetDate = dt(a.targetDate) ?? null;
      const row = await updateSegmentRow(ctx, roadmapItems, seg, str(a.id), patch, 'roadmap item');
      await afterRoadmapWrite(roadmapWriteScope(ctx, seg), before, row as Record<string, unknown>);
      return row;
    },
  }),
  segmentTool({ tool: 'roadmap.delete', mutates: true, description: 'Delete a roadmap item by id.', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => {
      const rows = await ctx.db.delete(roadmapItems).where(and(eq(roadmapItems.id, str(a.id)), eq(roadmapItems.tenantId, ctx.tenantId), eq(roadmapItems.segmentId, seg))).returning({ id: roadmapItems.id, projectId: roadmapItems.projectId });
      if (rows[0]) await afterRoadmapWrite(roadmapWriteScope(ctx, seg), rows[0], null);
      return { deleted: rows.length > 0 ? str(a.id) : null };
    } }),
];

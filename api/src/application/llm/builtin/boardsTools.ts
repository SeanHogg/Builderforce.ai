import { boardsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * boards built-in tools — the `boards` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq } from 'drizzle-orm';
import { boards, swimlanes } from '../../../infrastructure/database/schema';
import { num, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { patchNum, patchStr, touchedPatch } from '../builtinToolPatch';
import { deleteLaneAssignments, forLane, insertLaneAssignment, laneAgentAssignments } from '../../swimlane/laneAgentAssignments';
import { invalidateBoardLaneOrdinals } from '../../swimlane/laneOrdinals';
import { deleteBoardRow, updateBoardRow } from '../../swimlane/boardWrites';
import { segmentTool } from './toolFactories';

export const BOARDS_TOOLS: BuiltinTool[] = [
  // ---- Autonomous boards + swimlanes + swimlane agents. All segment-scoped; child writes
  //       are verified through their tenant+segment-scoped parent. boards.dispatches SKIPPED
  //       (computed live per-agent status across ticket_runs/agent_dispatches, not a table read). ----
  segmentTool({ ...definitions['boards.get'], run: async (ctx, a, seg) => { const [board] = await ctx.db.select().from(boards).where(and(eq(boards.id, str(a.boardId)), eq(boards.tenantId, ctx.tenantId), eq(boards.segmentId, seg))).limit(1); if (!board) return null; const lanes = await ctx.db.select().from(swimlanes).where(and(eq(swimlanes.boardId, board.id), eq(swimlanes.tenantId, ctx.tenantId), eq(swimlanes.segmentId, seg))).orderBy(swimlanes.position); return { ...board, swimlanes: lanes }; } }),
  segmentTool({
    ...definitions['boards.create'],
    run: async (ctx, a, seg) => {
      await ctx.projects.getProject(idArg(a.projectId, 'projectId'), ctx.tenantId); // tenant-ownership guard
      const [existing] = await ctx.db.select().from(boards).where(and(eq(boards.projectId, idArg(a.projectId, 'projectId')), eq(boards.tenantId, ctx.tenantId), eq(boards.segmentId, seg))).limit(1);
      if (existing) return existing;
      const [row] = await ctx.db.insert(boards).values({ tenantId: ctx.tenantId, segmentId: seg, projectId: idArg(a.projectId, 'projectId'), name: str(a.name), ...(a.maxConcurrentTickets != null ? { maxConcurrentTickets: num(a.maxConcurrentTickets) } : {}) }).returning();
      return row;
    },
  }),
  segmentTool({
    ...definitions['boards.update'],
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { name: patchStr, maxConcurrentTickets: patchNum });
      const row = await updateBoardRow(ctx.env, ctx.db, { tenantId: ctx.tenantId, boardId: str(a.boardId), patch: patch as Partial<typeof boards.$inferInsert>, also: eq(boards.segmentId, seg) });
      if (!row) throw new Error('board not found');
      return row;
    },
  }),
  segmentTool({ ...definitions['boards.remove'], run: async (ctx, a, seg) => { const deleted = await deleteBoardRow(ctx.env, ctx.db, { tenantId: ctx.tenantId, boardId: str(a.boardId), also: eq(boards.segmentId, seg) }); return { deleted: deleted ? str(a.boardId) : null }; } }),

  segmentTool({ ...definitions['swimlanes.list'], run: async (ctx, a, seg) => { const [board] = await ctx.db.select({ id: boards.id }).from(boards).where(and(eq(boards.id, str(a.boardId)), eq(boards.tenantId, ctx.tenantId), eq(boards.segmentId, seg))).limit(1); if (!board) return []; return ctx.db.select().from(swimlanes).where(and(eq(swimlanes.boardId, board.id), eq(swimlanes.tenantId, ctx.tenantId), eq(swimlanes.segmentId, seg))).orderBy(swimlanes.position); } }),
  segmentTool({
    ...definitions['swimlanes.create'],
    run: async (ctx, a, seg) => {
      const [board] = await ctx.db.select({ id: boards.id }).from(boards).where(and(eq(boards.id, str(a.boardId)), eq(boards.tenantId, ctx.tenantId), eq(boards.segmentId, seg))).limit(1);
      if (!board) throw new Error('board not found');
      const [row] = await ctx.db.insert(swimlanes).values({ tenantId: ctx.tenantId, segmentId: seg, boardId: board.id, key: str(a.key), name: str(a.name), ...(a.position != null ? { position: num(a.position) } : {}) }).returning();
      await invalidateBoardLaneOrdinals(ctx.env, ctx.db, board.id);
      return row;
    },
  }),
  segmentTool({ ...definitions['swimlanes.remove'], run: async (ctx, a, seg) => { const [board] = await ctx.db.select({ id: boards.id }).from(boards).where(and(eq(boards.id, str(a.boardId)), eq(boards.tenantId, ctx.tenantId), eq(boards.segmentId, seg))).limit(1); if (!board) return { deleted: null }; const rows = await ctx.db.delete(swimlanes).where(and(eq(swimlanes.id, str(a.laneId)), eq(swimlanes.boardId, board.id), eq(swimlanes.tenantId, ctx.tenantId), eq(swimlanes.segmentId, seg))).returning({ id: swimlanes.id }); if (rows.length > 0) await invalidateBoardLaneOrdinals(ctx.env, ctx.db, board.id); return { deleted: rows.length > 0 ? str(a.laneId) : null }; } }),

  segmentTool({ ...definitions['swimlane_agents.list'], run: async (ctx, a, seg) => { const [lane] = await ctx.db.select({ id: swimlanes.id }).from(swimlanes).innerJoin(boards, eq(swimlanes.boardId, boards.id)).where(and(eq(swimlanes.id, str(a.laneId)), eq(boards.id, str(a.boardId)), eq(swimlanes.tenantId, ctx.tenantId), eq(swimlanes.segmentId, seg))).limit(1); if (!lane) return []; return ctx.db.select().from(laneAgentAssignments).where(forLane(lane.id, eq(laneAgentAssignments.tenantId, ctx.tenantId), eq(laneAgentAssignments.segmentId, seg))).orderBy(laneAgentAssignments.position); } }),
  segmentTool({
    ...definitions['swimlane_agents.create'],
    run: async (ctx, a, seg) => {
      const [lane] = await ctx.db.select({ id: swimlanes.id }).from(swimlanes).innerJoin(boards, eq(swimlanes.boardId, boards.id)).where(and(eq(swimlanes.id, str(a.laneId)), eq(boards.id, str(a.boardId)), eq(swimlanes.tenantId, ctx.tenantId), eq(swimlanes.segmentId, seg))).limit(1);
      if (!lane) throw new Error('swimlane not found');
      return insertLaneAssignment(ctx.db, ctx.env, { tenantId: ctx.tenantId, segmentId: seg, swimlaneId: lane.id, agentKind: str(a.agentKind), agentRef: str(a.agentRef), role: a.role != null ? str(a.role) : 'agent', ...(a.model != null ? { model: str(a.model) } : {}) });
    },
  }),
  segmentTool({ ...definitions['swimlane_agents.remove'], run: async (ctx, a, seg) => { const [lane] = await ctx.db.select({ id: swimlanes.id }).from(swimlanes).innerJoin(boards, eq(swimlanes.boardId, boards.id)).where(and(eq(swimlanes.id, str(a.laneId)), eq(boards.id, str(a.boardId)), eq(swimlanes.tenantId, ctx.tenantId), eq(swimlanes.segmentId, seg))).limit(1); if (!lane) return { deleted: null }; const removed = await deleteLaneAssignments(ctx.db, ctx.env, ctx.tenantId, lane.id, eq(laneAgentAssignments.id, str(a.id)), eq(laneAgentAssignments.segmentId, seg)); return { deleted: removed.length > 0 ? str(a.id) : null }; } }),
];

import { strategyTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * strategy built-in tools — the `strategy` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc } from 'drizzle-orm';
import { findNearDuplicateByTitle } from '@builderforce/agent-tools';
import { clampLimit, LIST_MAX_LIMIT } from '../listProjection';
import { parseTicketStatus, TICKET_STATUS_VALUES } from '@builderforce/agent-loop';
import { portfolios, initiatives, objectives, objectiveLinks, keyResults } from '../../../infrastructure/database/schema';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { convertWorkItemType, promoteOrphanOkrEpics, ConvertError, type WorkItemKind } from '../../workitem/convertWorkItemType';
import { N, num, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { patchNum, patchStr, touchedPatch } from '../builtinToolPatch';
import { requireSegmentRow, updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool, deleteTool } from './toolFactories';
import {
  listEnvelope,
  compactRow,
  PORTFOLIO_LIST_FIELDS,
  dt,
  bumpPmo,
  storedStatus,
  storedRow,
  INITIATIVE_LIST_FIELDS,
  OBJECTIVE_LIST_FIELDS,
  KEY_RESULT_LIST_FIELDS,
} from './shared';

export const STRATEGY_TOOLS: BuiltinTool[] = [
  // ---- Strategy: Portfolios ▸ Initiatives ▸ OKRs (objectives + key results) ----
  // OKRs live in their OWN tables (segment-scoped), NOT on the task board. A board
  // Epic is a delivery container; an Objective is a strategic goal whose progress
  // rolls up from its Key Results. Capture OKRs with objectives.create +
  // key_results.create, then link the delivering epics/initiatives via
  // objectives.add_link. This is the single server-side source both the web Brain
  // and the VS Code chat consume.
  segmentTool({ ...definitions['portfolios.list'], run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(portfolios).where(and(eq(portfolios.tenantId, ctx.tenantId), eq(portfolios.segmentId, seg))).orderBy(desc(portfolios.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('portfolios', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, PORTFOLIO_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  {
    ...definitions['portfolios.create'],
    parameters: obj({ name: S, description: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.portfolio] }, targetDate: S }, ['name']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [row] = await ctx.db.insert(portfolios).values({ tenantId: ctx.tenantId, segmentId: seg, name, description: a.description != null ? str(a.description) : null, ...(a.status !== undefined ? { status: parseTicketStatus('portfolio', a.status) } : {}), targetDate: dt(a.targetDate) }).returning();
      await bumpPmo(ctx);
      return row;
    },
  },
  segmentTool({
    ...definitions['portfolios.update'],
    parameters: obj({ id: S, name: S, description: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.portfolio] }, targetDate: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { name: patchStr, description: patchStr });
      if (a.status !== undefined) patch.status = parseTicketStatus('portfolio', a.status, storedStatus(await storedRow(ctx, portfolios, str(a.id), seg)));
      if (a.targetDate != null) patch.targetDate = dt(a.targetDate);
      const row = await updateSegmentRow(ctx, portfolios, seg, str(a.id), patch, 'portfolio');
      await bumpPmo(ctx);
      return row;
    },
  }),
  deleteTool({ ...definitions['portfolios.delete'], table: portfolios, after: bumpPmo }),

  segmentTool({ ...definitions['initiatives.list'], run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(initiatives).where(and(eq(initiatives.tenantId, ctx.tenantId), eq(initiatives.segmentId, seg))).orderBy(desc(initiatives.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('initiatives', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, INITIATIVE_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  {
    ...definitions['initiatives.create'],
    parameters: obj({ name: S, description: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.initiative] }, portfolioId: S, startDate: S, targetDate: S }, ['name', 'startDate', 'targetDate']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      // Enforced in the RUNNER as well as the schema: a model can omit a "required"
      // field, and the whole point of this rule is that no path may create a
      // container with no window (the same guard the REST tracker applies).
      const initStart = dt(a.startDate); const initTarget = dt(a.targetDate);
      if (!initStart || !initTarget) throw new Error('startDate and targetDate are required (YYYY-MM-DD)');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [row] = await ctx.db.insert(initiatives).values({ tenantId: ctx.tenantId, segmentId: seg, name, description: a.description != null ? str(a.description) : null, ...(a.status !== undefined ? { status: parseTicketStatus('initiative', a.status) } : {}), portfolioId: a.portfolioId != null ? str(a.portfolioId) : null, startDate: initStart, targetDate: initTarget }).returning();
      await bumpPmo(ctx);
      return row;
    },
  },
  segmentTool({
    ...definitions['initiatives.update'],
    parameters: obj({ id: S, name: S, description: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.initiative] }, portfolioId: { type: ['string', 'null'] }, startDate: S, targetDate: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { name: patchStr, description: patchStr });
      if (a.status !== undefined) patch.status = parseTicketStatus('initiative', a.status, storedStatus(await storedRow(ctx, initiatives, str(a.id), seg)));
      if ('portfolioId' in a) patch.portfolioId = a.portfolioId != null ? str(a.portfolioId) : null;
      if (a.startDate != null) patch.startDate = dt(a.startDate);
      if (a.targetDate != null) patch.targetDate = dt(a.targetDate);
      const row = await updateSegmentRow(ctx, initiatives, seg, str(a.id), patch, 'initiative');
      await bumpPmo(ctx);
      return row;
    },
  }),
  deleteTool({ ...definitions['initiatives.delete'], table: initiatives, after: bumpPmo }),

  segmentTool({ ...definitions['objectives.list'], run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(objectives).where(and(eq(objectives.tenantId, ctx.tenantId), eq(objectives.segmentId, seg))).orderBy(desc(objectives.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('objectives', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, OBJECTIVE_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  {
    ...definitions['objectives.create'],
    description: 'Create an OKR Objective — a strategic, qualitative goal (e.g. "Unlock recurring revenue"). This populates the Portfolio ▸ OKRs tab. Do NOT model OKRs as board Epics. SCOPE the objective by passing exactly one of projectId (a goal FOR a specific project — this is what satisfies that project\'s "Direction" / "goal or OKR linked" health check), initiativeId, or portfolioId (omit all three for a workspace/org-level objective). Then add measurable targets with key_results.create and link the delivering epics/initiatives with objectives.add_link. status: ' + TICKET_STATUS_VALUES.objective.join('|') + '; period is an optional label like "2026-Q2". startDate and endDate are REQUIRED (YYYY-MM-DD) — an objective with no window renders permanently unscoped on the planning spine, because a brand-new objective has no key results or linked work for its dates to be derived from. Idempotent: an objective with the same title already in this workspace is returned ({ deduped: true, … }) instead of duplicated.',
    parameters: obj({ title: S, description: S, period: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.objective] }, projectId: N, portfolioId: S, initiativeId: S, startDate: S, endDate: S }, ['title', 'startDate', 'endDate']),
    run: async (ctx, a) => {
      const title = str(a.title).trim(); if (!title) throw new Error('title is required');
      // Enforced in the RUNNER as well as the schema — a model can omit a "required"
      // field, and no path may create a container with no window (same guard as the
      // REST tracker). Checked BEFORE the dedupe read so a bad call costs no query.
      const objStart = dt(a.startDate); const objEnd = dt(a.endDate);
      if (!objStart || !objEnd) throw new Error('startDate and endDate are required (YYYY-MM-DD)');
      const objStatus = a.status !== undefined ? parseTicketStatus('objective', a.status) : undefined;
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      // Idempotent create — a same-title objective in this tenant/segment is returned
      // rather than duplicated (guards roadmap-reconciliation reruns).
      const existingObjectives = await ctx.db.select().from(objectives).where(and(eq(objectives.tenantId, ctx.tenantId), eq(objectives.segmentId, seg)));
      const dupeObjective = findNearDuplicateByTitle(title, existingObjectives as Array<{ title?: unknown }>, (o) => o.title);
      if (dupeObjective) return { ...(dupeObjective as object), deduped: true, dedupedOn: String((dupeObjective as { title?: unknown }).title ?? ''), note: 'An objective for this work already exists. Nothing was created — update that objective instead of filing another.' };
      const [row] = await ctx.db.insert(objectives).values({
        tenantId: ctx.tenantId, segmentId: seg, title,
        description: a.description != null ? str(a.description) : null,
        period: a.period != null ? str(a.period) : null,
        ...(objStatus != null ? { status: objStatus } : {}),
        projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null,
        portfolioId: a.portfolioId != null ? str(a.portfolioId) : null,
        initiativeId: a.initiativeId != null ? str(a.initiativeId) : null,
        startDate: objStart, endDate: objEnd,
      }).returning();
      await bumpPmo(ctx);
      return row;
    },
  },
  segmentTool({
    ...definitions['objectives.update'],
    parameters: obj({ id: S, title: S, description: S, period: S, status: { type: 'string', enum: [...TICKET_STATUS_VALUES.objective] }, projectId: { type: ['number', 'null'] }, portfolioId: { type: ['string', 'null'] }, initiativeId: { type: ['string', 'null'] }, startDate: S, endDate: S }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { title: patchStr, description: patchStr, period: patchStr });
      if (a.status !== undefined) patch.status = parseTicketStatus('objective', a.status, storedStatus(await storedRow(ctx, objectives, str(a.id), seg)));
      if ('projectId' in a) patch.projectId = a.projectId != null ? idArg(a.projectId, 'projectId') : null;
      if ('portfolioId' in a) patch.portfolioId = a.portfolioId != null ? str(a.portfolioId) : null;
      if ('initiativeId' in a) patch.initiativeId = a.initiativeId != null ? str(a.initiativeId) : null;
      if (a.startDate != null) patch.startDate = dt(a.startDate);
      if (a.endDate != null) patch.endDate = dt(a.endDate);
      const row = await updateSegmentRow(ctx, objectives, seg, str(a.id), patch, 'objective');
      await bumpPmo(ctx);
      return row;
    },
  }),
  deleteTool({ ...definitions['objectives.delete'], table: objectives, after: bumpPmo }),
  {
    ...definitions['objectives.add_link'],
    run: async (ctx, a) => {
      const { seg } = await requireSegmentRow(ctx, objectives, str(a.objectiveId), 'objective');
      const linkKind = str(a.linkKind);
      const [row] = await ctx.db.insert(objectiveLinks).values({
        tenantId: ctx.tenantId, segmentId: seg, objectiveId: str(a.objectiveId), linkKind,
        initiativeId: linkKind === 'initiative' && a.initiativeId != null ? str(a.initiativeId) : null,
        taskId: (linkKind === 'epic' || linkKind === 'task') && a.taskId != null ? idArg(a.taskId, 'taskId') : null,
      }).returning();
      await bumpPmo(ctx);
      return row;
    },
  },
  segmentTool({ ...definitions['objectives.remove_link'], run: async (ctx, a, seg) => { const rows = await ctx.db.delete(objectiveLinks).where(and(eq(objectiveLinks.id, str(a.linkId)), eq(objectiveLinks.objectiveId, str(a.objectiveId)), eq(objectiveLinks.tenantId, ctx.tenantId), eq(objectiveLinks.segmentId, seg))).returning({ id: objectiveLinks.id }); await bumpPmo(ctx); return { deleted: rows.length > 0 ? str(a.linkId) : null }; } }),
  segmentTool({
    ...definitions['work_items.convert_type'],
    run: async (ctx, a, seg) => {
      try {
        return await convertWorkItemType(
          { db: ctx.db, tasks: ctx.tasks, env: ctx.env },
          {
            tenantId: ctx.tenantId,
            segmentId: seg,
            sourceKind: str(a.fromKind) as WorkItemKind,
            sourceId: str(a.id),
            target: str(a.toKind) as WorkItemKind,
            projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined,
          },
        );
      } catch (e) {
        if (e instanceof ConvertError) throw new Error(e.message);
        throw e;
      }
    },
  }),
  {
    ...definitions['objectives.promote_orphans'],
    run: async (ctx, a) => {
      const res = await promoteOrphanOkrEpics(
        { db: ctx.db, tasks: ctx.tasks, env: ctx.env },
        { tenantId: ctx.tenantId, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined },
      );
      await bumpPmo(ctx);
      return res;
    },
  },

  segmentTool({ ...definitions['key_results.list'], run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(keyResults).where(and(eq(keyResults.tenantId, ctx.tenantId), eq(keyResults.segmentId, seg))).orderBy(desc(keyResults.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('key_results', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, KEY_RESULT_LIST_FIELDS)), clampLimit(a.limit)); } }),
  {
    ...definitions['key_results.create'],
    run: async (ctx, a) => {
      const title = str(a.title).trim(); if (!title) throw new Error('title is required');
      const { seg } = await requireSegmentRow(ctx, objectives, str(a.objectiveId), 'objective');
      // Idempotent create — a same-title KR already under this objective is returned
      // rather than duplicated.
      const existingKrs = await ctx.db.select().from(keyResults).where(and(eq(keyResults.tenantId, ctx.tenantId), eq(keyResults.segmentId, seg), eq(keyResults.objectiveId, str(a.objectiveId))));
      const dupeKr = findNearDuplicateByTitle(title, existingKrs as Array<{ title?: unknown }>, (k) => k.title);
      if (dupeKr) return { ...(dupeKr as object), deduped: true, dedupedOn: String((dupeKr as { title?: unknown }).title ?? ''), note: 'A key result for this measure already exists under the objective. Nothing was created — update that key result instead of filing another.' };
      const [row] = await ctx.db.insert(keyResults).values({
        tenantId: ctx.tenantId, segmentId: seg, objectiveId: str(a.objectiveId), title,
        ...(a.metricType != null ? { metricType: str(a.metricType) } : {}),
        ...(a.startValue != null ? { startValue: num(a.startValue) } : {}),
        ...(a.targetValue != null ? { targetValue: num(a.targetValue) } : {}),
        ...(a.currentValue != null ? { currentValue: num(a.currentValue) } : {}),
        unit: a.unit != null ? str(a.unit) : null,
        ...(a.status != null ? { status: str(a.status) } : {}),
      }).returning();
      await bumpPmo(ctx);
      return row;
    },
  },
  segmentTool({
    ...definitions['key_results.update'],
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { title: patchStr, metricType: patchStr, startValue: patchNum, targetValue: patchNum, currentValue: patchNum, unit: patchStr, status: patchStr });
      const row = await updateSegmentRow(ctx, keyResults, seg, str(a.id), patch, 'key result');
      await bumpPmo(ctx);
      return row;
    },
  }),
  deleteTool({ ...definitions['key_results.delete'], table: keyResults, after: bumpPmo }),
];

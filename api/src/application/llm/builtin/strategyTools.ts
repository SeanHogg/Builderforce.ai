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
  segmentTool({ tool: 'portfolios.list', mutates: false, description: 'List portfolios (top of the strategy hierarchy; compact: id/name/status/owner/targetDate + snippet), capped by limit (default 50, max 200).', parameters: obj({ limit: N }), run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(portfolios).where(and(eq(portfolios.tenantId, ctx.tenantId), eq(portfolios.segmentId, seg))).orderBy(desc(portfolios.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('portfolios', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, PORTFOLIO_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  {
    tool: 'portfolios.create', mutates: true,
    description: 'Create a portfolio (a strategic grouping that initiatives and OKRs attach to).',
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
    tool: 'portfolios.update', mutates: true,
    description: "Update a portfolio (name/description/status/targetDate).",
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
  deleteTool({ tool: 'portfolios.delete', description: 'Delete a portfolio.', table: portfolios, after: bumpPmo }),

  segmentTool({ tool: 'initiatives.list', mutates: false, description: 'List initiatives (programs of work under a portfolio; compact: id/portfolioId/name/status/owner/dates + snippet), capped by limit (default 50, max 200).', parameters: obj({ limit: N }), run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(initiatives).where(and(eq(initiatives.tenantId, ctx.tenantId), eq(initiatives.segmentId, seg))).orderBy(desc(initiatives.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('initiatives', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, INITIATIVE_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  {
    tool: 'initiatives.create', mutates: true,
    description: 'Create an initiative under a portfolio (pass portfolioId). startDate and targetDate are REQUIRED (YYYY-MM-DD): an initiative with no window renders permanently unscoped on the planning spine, because a brand-new initiative has no children for its dates to be derived from.',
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
    tool: 'initiatives.update', mutates: true,
    description: 'Update an initiative (name/description/status/portfolioId/dates). Pass portfolioId to MOVE the initiative into that portfolio, or portfolioId=null to unassign it (make it a top-level initiative under no portfolio).',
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
  deleteTool({ tool: 'initiatives.delete', description: 'Delete an initiative.', table: initiatives, after: bumpPmo }),

  segmentTool({ tool: 'objectives.list', mutates: false, description: 'List OKR objectives — the strategic goals on the Portfolio ▸ OKRs tab, NOT board Epics (compact: id/title/status/period/owner + snippet), capped by limit (default 50, max 200).', parameters: obj({ limit: N }), run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(objectives).where(and(eq(objectives.tenantId, ctx.tenantId), eq(objectives.segmentId, seg))).orderBy(desc(objectives.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('objectives', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, OBJECTIVE_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  {
    tool: 'objectives.create', mutates: true,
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
    tool: 'objectives.update', mutates: true,
    description: 'Update an OKR objective (title/description/status/period/OWNER/dates). REASSIGN the objective\'s owner (the parent scope shown on the Portfolio ▸ OKRs tab) by passing exactly ONE of portfolioId / initiativeId / projectId and setting the other two to null — e.g. { portfolioId: "pf_123", initiativeId: null, projectId: null } attaches it to that portfolio. Pass all three null to make it an org-level (workspace) objective owned by nothing. Omit a field entirely to leave it unchanged.',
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
  deleteTool({ tool: 'objectives.delete', description: 'Delete an OKR objective (and its key results).', table: objectives, after: bumpPmo }),
  {
    tool: 'objectives.add_link', mutates: true,
    description: 'Link a delivery work-item to an OKR objective — the lineage edge. linkKind="initiative" needs initiativeId; "epic"/"task" needs the numeric taskId (an Epic IS a task with taskType="epic"). Connects board work to the objective it advances.',
    parameters: obj({ objectiveId: S, linkKind: { type: 'string', enum: ['initiative', 'epic', 'task'] }, initiativeId: S, taskId: N }, ['objectiveId', 'linkKind']),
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
  segmentTool({ tool: 'objectives.remove_link', mutates: true, description: 'Remove an objective ▸ work-item link by linkId.', parameters: obj({ objectiveId: S, linkId: S }, ['objectiveId', 'linkId']), run: async (ctx, a, seg) => { const rows = await ctx.db.delete(objectiveLinks).where(and(eq(objectiveLinks.id, str(a.linkId)), eq(objectiveLinks.objectiveId, str(a.objectiveId)), eq(objectiveLinks.tenantId, ctx.tenantId), eq(objectiveLinks.segmentId, seg))).returning({ id: objectiveLinks.id }); await bumpPmo(ctx); return { deleted: rows.length > 0 ? str(a.linkId) : null }; } }),
  segmentTool({
    tool: 'work_items.convert_type', mutates: true,
    description: 'Change a work-item\'s TYPE across the board ⇄ OKR boundary. Use this to fix items modelled as the wrong type — e.g. an Epic named "OKR 1 …" that should be a real OKR Objective (so it appears on the OKRs tab + satisfies the project 360 "Direction"). fromKind = what it is now (task|epic = a board task; objective = an OKR); id = the numeric task id, or the objective uuid; toKind = what to make it. Promoting a board item to an objective re-links its child tasks to the new objective and scopes it to the item\'s project; demoting an objective to a task/epic re-parents its linked tasks and DROPS its key results. For objective → task/epic on an objective with no project, pass projectId.',
    parameters: obj({ fromKind: { type: 'string', enum: ['task', 'epic', 'objective'] }, id: S, toKind: { type: 'string', enum: ['task', 'epic', 'objective'] }, projectId: N }, ['fromKind', 'id', 'toKind']),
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
    tool: 'objectives.promote_orphans', mutates: true,
    description: 'Bulk-fix OKRs modelled as the wrong TYPE: promote EVERY board Epic whose title starts with "OKR" (e.g. "OKR 1 — Grow revenue") into a real OKR Objective, so it appears on the Portfolio ▸ OKRs tab and satisfies each project\'s 360 "Direction". One call sweeps the whole workspace; pass projectId to limit it to one board. Skips Epics already linked to an objective. Manager action. Returns { promoted, ids }.',
    parameters: obj({ projectId: N }),
    run: async (ctx, a) => {
      const res = await promoteOrphanOkrEpics(
        { db: ctx.db, tasks: ctx.tasks, env: ctx.env },
        { tenantId: ctx.tenantId, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined },
      );
      await bumpPmo(ctx);
      return res;
    },
  },

  segmentTool({ tool: 'key_results.list', mutates: false, description: 'List key results (the measurable targets under OKR objectives; compact: id/objectiveId/title/metric/current/target/unit/status), capped by limit (default 50, max 200).', parameters: obj({ limit: N }), run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(keyResults).where(and(eq(keyResults.tenantId, ctx.tenantId), eq(keyResults.segmentId, seg))).orderBy(desc(keyResults.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('key_results', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, KEY_RESULT_LIST_FIELDS)), clampLimit(a.limit)); } }),
  {
    tool: 'key_results.create', mutates: true,
    description: 'Create a measurable Key Result under an Objective (objectiveId). A KR moves startValue→targetValue; progress rolls up into the objective and the OKR dashboard. metricType: number|percent|currency|boolean; status: on_track|at_risk|off_track|done. Give each objective 2–5. Idempotent: a KR with the same title already under that objective is returned ({ deduped: true, … }) instead of duplicated.',
    parameters: obj({ objectiveId: S, title: S, metricType: { type: 'string', enum: ['number', 'percent', 'currency', 'boolean'] }, startValue: N, targetValue: N, currentValue: N, unit: S, status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track', 'done'] } }, ['objectiveId', 'title']),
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
    tool: 'key_results.update', mutates: true,
    description: 'Update a key result — most often currentValue to record progress (also title/metricType/start/target/unit/status).',
    parameters: obj({ id: S, title: S, metricType: { type: 'string', enum: ['number', 'percent', 'currency', 'boolean'] }, startValue: N, targetValue: N, currentValue: N, unit: S, status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track', 'done'] } }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { title: patchStr, metricType: patchStr, startValue: patchNum, targetValue: patchNum, currentValue: patchNum, unit: patchStr, status: patchStr });
      const row = await updateSegmentRow(ctx, keyResults, seg, str(a.id), patch, 'key result');
      await bumpPmo(ctx);
      return row;
    },
  }),
  deleteTool({ tool: 'key_results.delete', description: 'Delete a key result.', table: keyResults, after: bumpPmo }),
];

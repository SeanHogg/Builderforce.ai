/**
 * alerts built-in tools — the `alerts` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { and, eq, desc, type SQL } from 'drizzle-orm';
import { clampLimit, LIST_MAX_LIMIT } from '../listProjection';
import { workflows, workflowDefinitions, alerts, alertEvents, activityLog } from '../../../infrastructure/database/schema';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { B, N, num, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { patchId, patchNum, PATCH_BOOL, patchStr, touchedPatch } from '../builtinToolPatch';
import { updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool, deleteTool } from './toolFactories';
import { listEnvelope, compactRow, WORKFLOW_DEF_LIST_FIELDS } from './shared';

export const ALERTS_TOOLS: BuiltinTool[] = [
  // ---- Alerts (segment-scoped rules) + alert events (tenant-scoped) ----
  segmentTool({ tool: 'alerts.list', mutates: false, description: 'List threshold alert rules defined on platform metrics.', parameters: obj({}), run: async (ctx, _a, seg) => { return ctx.db.select().from(alerts).where(and(eq(alerts.tenantId, ctx.tenantId), eq(alerts.segmentId, seg))).orderBy(desc(alerts.createdAt)).limit(200); } }),
  {
    tool: 'alerts.create', mutates: true,
    description: 'Create a threshold alert rule. It fires when metric over windowDays satisfies comparator vs threshold. comparator: gt|lt|gte|lte; scopeKind: tenant|project|team.',
    parameters: obj({ name: S, metric: S, comparator: { type: 'string', enum: ['gt', 'lt', 'gte', 'lte'] }, threshold: N, windowDays: N, scopeKind: { type: 'string', enum: ['tenant', 'project', 'team'] }, notifySlack: B, notifyEmail: B }, ['name', 'metric', 'comparator', 'threshold']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      const [row] = await ctx.db.insert(alerts).values({
        tenantId: ctx.tenantId, segmentId: seg, name, metric: str(a.metric), comparator: str(a.comparator), threshold: num(a.threshold),
        ...(a.windowDays != null ? { windowDays: num(a.windowDays) } : {}),
        ...(a.scopeKind != null ? { scopeKind: str(a.scopeKind) } : {}),
        ...(typeof a.notifySlack === 'boolean' ? { notifySlack: a.notifySlack } : {}),
        ...(typeof a.notifyEmail === 'boolean' ? { notifyEmail: a.notifyEmail } : {}),
      }).returning();
      return row;
    },
  },
  segmentTool({
    tool: 'alerts.update', mutates: true,
    description: 'Update an alert rule (toggle enabled, change threshold/comparator/metric/window/scope/notify channels).',
    parameters: obj({ id: S, name: S, metric: S, comparator: { type: 'string', enum: ['gt', 'lt', 'gte', 'lte'] }, threshold: N, windowDays: N, scopeKind: { type: 'string', enum: ['tenant', 'project', 'team'] }, notifySlack: B, notifyEmail: B, enabled: B, cooldownHours: N }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { name: patchStr, metric: patchStr, comparator: patchStr, threshold: patchNum, windowDays: patchNum, scopeKind: patchStr, notifySlack: PATCH_BOOL, notifyEmail: PATCH_BOOL, enabled: PATCH_BOOL, cooldownHours: patchNum });
      return updateSegmentRow(ctx, alerts, seg, str(a.id), patch, 'alert');
    },
  }),
  deleteTool({ tool: 'alerts.delete', description: 'Delete an alert rule.', table: alerts }),
  { tool: 'alerts.events', mutates: false, description: 'List recent alert firings (events), optionally filtered by status (triggered|acknowledged|resolved).', parameters: obj({ limit: N, status: { type: 'string', enum: ['triggered', 'acknowledged', 'resolved'] } }), run: (ctx, a) => { const tenantIdWhere = a.status != null ? and(eq(alertEvents.tenantId, ctx.tenantId), eq(alertEvents.status, str(a.status))) : eq(alertEvents.tenantId, ctx.tenantId); return ctx.db.select().from(alertEvents).where(tenantIdWhere).orderBy(desc(alertEvents.createdAt)).limit(clampLimit(a.limit)); } },
  { tool: 'alerts.acknowledge', mutates: true, description: 'Acknowledge an alert firing (event).', parameters: obj({ id: S }, ['id']), run: async (ctx, a) => { const [row] = await ctx.db.update(alertEvents).set({ status: 'acknowledged', acknowledgedAt: new Date() }).where(and(eq(alertEvents.id, str(a.id)), eq(alertEvents.tenantId, ctx.tenantId))).returning(); if (!row) throw new Error('alert event not found'); return row; } },

  // ---- Audit / activity (read from the unified activity_log stream) ----
  { tool: 'audit.list', mutates: false, description: 'List activity/audit events for the workspace (who did what, to what, when), optionally filtered by verb (e.g. "task.created", "user.login") / targetType (e.g. "task", "deployment").', parameters: obj({ limit: N, verb: S, targetType: S }), run: (ctx, a) => { const conds: SQL[] = [eq(activityLog.tenantId, ctx.tenantId)]; if (a.verb != null) conds.push(eq(activityLog.verb, str(a.verb))); if (a.targetType != null) conds.push(eq(activityLog.targetType, str(a.targetType))); return ctx.db.select().from(activityLog).where(and(...conds)).orderBy(desc(activityLog.id)).limit(clampLimit(a.limit)); } },

  // ---- Workflow DEFINITIONS (design-time graphs) — distinct from the `workflows` (RUNS) table the
  //       workflows.list/get tools above read. New `workflow_definitions` domain to avoid name collision.
  //       Segment-scoped. (run / import_yaml SKIPPED — they dispatch executions / parse YAML, not table ops.) ----
  segmentTool({ tool: 'workflow_definitions.list', mutates: false, description: 'List workflow DEFINITIONS (the visually-authored agentic graphs; compact: id/name/projectId + snippet — the full node/edge graph is dropped here, read it with workflow_definitions.get), distinct from workflow runs. Capped by limit (default 50, max 200).', parameters: obj({ limit: N }), run: async (ctx, a, seg) => { const rows = await ctx.db.select().from(workflowDefinitions).where(and(eq(workflowDefinitions.tenantId, ctx.tenantId), eq(workflowDefinitions.segmentId, seg))).orderBy(desc(workflowDefinitions.updatedAt)).limit(LIST_MAX_LIMIT); return listEnvelope('workflowDefinitions', rows.map((r) => compactRow(r as unknown as Record<string, unknown>, WORKFLOW_DEF_LIST_FIELDS, 'description')), clampLimit(a.limit)); } }),
  segmentTool({ tool: 'workflow_definitions.get', mutates: false, description: 'Get one workflow definition (with its graph) by id.', parameters: obj({ id: S }, ['id']), run: async (ctx, a, seg) => { return (await ctx.db.select().from(workflowDefinitions).where(and(eq(workflowDefinitions.id, str(a.id)), eq(workflowDefinitions.tenantId, ctx.tenantId), eq(workflowDefinitions.segmentId, seg))).limit(1))[0] ?? null; } }),
  {
    tool: 'workflow_definitions.create', mutates: true,
    description: 'Create a workflow definition (name + optional description/project).',
    parameters: obj({ name: S, description: S, projectId: N }, ['name']),
    run: async (ctx, a) => {
      const name = str(a.name).trim(); if (!name) throw new Error('name is required');
      const seg = await resolveSegment(ctx.db, ctx.tenantId);
      if (a.projectId != null) await ctx.projects.getProject(idArg(a.projectId, 'projectId'), ctx.tenantId); // tenant-ownership guard
      const [row] = await ctx.db.insert(workflowDefinitions).values({ id: crypto.randomUUID(), tenantId: ctx.tenantId, segmentId: seg, name, description: a.description != null ? str(a.description) : null, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null }).returning();
      return row;
    },
  },
  segmentTool({
    tool: 'workflow_definitions.update', mutates: true,
    description: 'Update a workflow definition (name/description/project).',
    parameters: obj({ id: S, name: S, description: S, projectId: N }, ['id']),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { name: patchStr, description: patchStr, projectId: patchId });
      return updateSegmentRow(ctx, workflowDefinitions, seg, str(a.id), patch, 'workflow definition');
    },
  }),
  deleteTool({ tool: 'workflow_definitions.remove', description: 'Delete a workflow definition.', table: workflowDefinitions }),

  // ---- Workflow RUNS (executions) — extends the existing workflows.list/get (the `workflows` table). ----
  { tool: 'workflow_runs.list', mutates: false, description: 'List workflow runs (executions), optionally filtered by status / project.', parameters: obj({ status: S, projectId: N }), run: (ctx, a) => { const conds: SQL[] = [eq(workflows.tenantId, ctx.tenantId)]; if (a.status != null) conds.push(eq(workflows.status, str(a.status) as never)); if (a.projectId != null) conds.push(eq(workflows.projectId, idArg(a.projectId, 'projectId'))); return ctx.db.select().from(workflows).where(and(...conds)).orderBy(desc(workflows.createdAt)).limit(200); } },
  { tool: 'workflow_runs.get', mutates: false, description: 'Get a workflow run by id.', parameters: obj({ id: S }, ['id']), run: async (ctx, a) => (await ctx.db.select().from(workflows).where(and(eq(workflows.id, str(a.id)), eq(workflows.tenantId, ctx.tenantId))).limit(1))[0] ?? null },
];

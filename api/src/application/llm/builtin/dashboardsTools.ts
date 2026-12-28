import { dashboardsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * dashboards built-in tools — the `dashboards` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { eq } from 'drizzle-orm';
import { agentRegistrations } from '../../../infrastructure/database/schema';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import {
  addDashboardWidget,
  createSavedDashboard,
  deleteSavedDashboard,
  listSavedDashboards,
  removeDashboardWidget,
  updateDashboardWidget,
  updateSavedDashboard,
} from '../../dashboards/savedDashboards';
import { num, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { segmentTool } from './toolFactories';

export const DASHBOARDS_TOOLS: BuiltinTool[] = [
  // ---- Agents: registered (read) + per-project + assignments ----
  // registered_agents.list is the tenant `agent_registrations` table (claude/openai/ollama/http
  // endpoints) under the web Brain's domain name so the dispatch layer (keyed on domain.method) reaches it.
  { ...definitions['registered_agents.list'], run: (ctx) => ctx.db.select().from(agentRegistrations).where(eq(agentRegistrations.tenantId, ctx.tenantId)).limit(200) },
  // Project staffing + every other agent assignment: AGENT_ASSIGNMENT_TOOLS
  // (agentAssignmentToolCatalog.ts), spread at the end of the catalog.

  // ---- Saved dashboards (segment-scoped) + widgets (tenant-scoped via parent dashboard) ----
  // THE dashboards application layer (application/dashboards/savedDashboards.ts) — the
  // same functions /api/dashboards runs, so a tool-made widget obeys the same metric
  // whitelist and ownership check as one made in the UI.
  // data/query SKIPPED here — they resolve metric values via computation (see the replayRoute tools below).
  { ...definitions['dashboards.list'], run: async (ctx) => listSavedDashboards(ctx.db, ctx.tenantId, await resolveSegment(ctx.db, ctx.tenantId)) },
  segmentTool({
    ...definitions['dashboards.create'],
    run: async (ctx, a, seg) => {
      const result = await createSavedDashboard(ctx.db, { tenantId: ctx.tenantId, segmentId: seg, name: a.name, isDefault: typeof a.isDefault === 'boolean' ? a.isDefault : null });
      if (!result.ok) throw new Error(result.error);
      return result.row;
    },
  }),
  segmentTool({
    ...definitions['dashboards.update'],
    run: async (ctx, a, seg) => {
      const row = await updateSavedDashboard(ctx.db, ctx.tenantId, seg, idArg(a.id, 'id'), {
        name: a.name != null ? str(a.name) : null,
        isDefault: typeof a.isDefault === 'boolean' ? a.isDefault : null,
      });
      if (!row) throw new Error('dashboard not found');
      return row;
    },
  }),
  { ...definitions['dashboards.delete'], run: async (ctx, a) => ({ deleted: await deleteSavedDashboard(ctx.db, ctx.tenantId, await resolveSegment(ctx.db, ctx.tenantId), idArg(a.id, 'id')) }) },
  {
    ...definitions['dashboards.add_widget'],
    run: async (ctx, a) => {
      const result = await addDashboardWidget(ctx.db, ctx.tenantId, idArg(a.dashboardId, 'dashboardId'), {
        metricKey: a.metricKey,
        viz: a.viz,
        title: a.title != null ? str(a.title) : undefined,
        position: a.position != null ? num(a.position) : undefined,
      });
      if (!result.ok) throw new Error(result.status === 404 ? 'dashboard not found' : result.error);
      return result.row;
    },
  },
  {
    ...definitions['dashboards.update_widget'],
    run: async (ctx, a) => {
      const result = await updateDashboardWidget(ctx.db, ctx.tenantId, idArg(a.dashboardId, 'dashboardId'), idArg(a.widgetId, 'widgetId'), {
        ...(a.metricKey != null ? { metricKey: str(a.metricKey) } : {}),
        ...(a.viz != null ? { viz: str(a.viz) } : {}),
        ...(a.title != null ? { title: str(a.title) } : {}),
        ...(a.position != null ? { position: num(a.position) } : {}),
      });
      if (!result.ok) throw new Error(result.status === 404 ? 'widget not found' : result.error);
      return result.row;
    },
  },
  { ...definitions['dashboards.remove_widget'], run: async (ctx, a) => ({ deleted: await removeDashboardWidget(ctx.db, ctx.tenantId, idArg(a.dashboardId, 'dashboardId'), idArg(a.widgetId, 'widgetId')) }) },
];

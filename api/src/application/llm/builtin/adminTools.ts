import { adminTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * admin built-in tools — the `admin` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { getErrorLogEntry, listErrorLogSources, queryErrorLog, summarizeErrorLog } from '../../observability/errorLogQuery';
import { num, str } from '../builtinToolSchema';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { argPatch, patchId, patchStr } from '../builtinToolPatch';
import { routeReplayTool } from './toolFactories';
import { summarizeModelStatuses, errorLogDb, errorLogFilters } from './shared';

export const ADMIN_TOOLS: BuiltinTool[] = [
  // ---- Connector catalog: what an integration step can actually CALL ----
  // A workflow step names a connector and an action by key. Without a way to
  // read the real keys, an author guesses them and the build fails on a typo,
  // so this is the lookup that makes a first-attempt integration step correct.
  routeReplayTool({ ...definitions['connectors.actions'], method: 'GET', path: '/api/connectors/actions' }),

  // ---- Workflow DEFINITIONS: write/run/import + computed reads not backed by a plain table op ----
  routeReplayTool({ ...definitions['workflows.create'], method: 'POST', path: '/api/workflow-definitions', body: (a) => ({ name: str(a.name), description: a.description != null ? str(a.description) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined }) }),
  routeReplayTool({ ...definitions['workflows.update'], method: 'PATCH', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}`, body: (a) => argPatch(a, { name: patchStr, description: patchStr, projectId: patchId }) }),
  routeReplayTool({ ...definitions['workflows.remove'], method: 'DELETE', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}` }),
  routeReplayTool({ ...definitions['workflows.run'], method: 'POST', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}/run`, body: (a) => ({ runtime: str(a.runtime), agentHostId: a.agentHostId != null ? idArg(a.agentHostId, 'agentHostId') : null, cloudAgentRef: a.cloudAgentRef != null ? str(a.cloudAgentRef) : null }) }),
  routeReplayTool({ ...definitions['workflows.import_yaml'], method: 'POST', path: '/api/workflow-definitions/import', body: (a) => ({ name: str(a.name), yaml: str(a.yaml) }) }),
  routeReplayTool({ ...definitions['workflows.runs'], method: 'GET', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}/runs` }),
  routeReplayTool({ ...definitions['workflows.run_targets'], method: 'GET', path: '/api/workflow-definitions/run-targets' }),
  routeReplayTool({ ...definitions['workflows.triggers'], method: 'GET', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}/triggers` }),

  // ---- Workflow RUNS: graph (computed node/edge view) ----
  routeReplayTool({ ...definitions['workflow_runs.graph'], method: 'GET', path: (a) => `/api/workflows/${encodeURIComponent(str(a.id))}/graph` }),

  // ---- Brain chat summarize (LLM call, not a table op) ----
  routeReplayTool({ ...definitions['brain.summarize'], method: 'POST', path: (a) => `/api/brain/chats/${idArg(a.chatId, 'chatId')}/summarize`, body: () => ({}) }),

  // ---- LLM proxy: usage / health / models ----
  routeReplayTool({ ...definitions['llm.usage'], method: 'GET', path: '/llm/v1/usage' }),
  { ...definitions['llm.health'], run: async (ctx, a) => { const full = await replayRoute(ctx, 'GET', '/llm/v1/health') as Record<string, unknown>; if (a.verbose === true) return full; return { status: full.status, service: full.service, timestamp: full.timestamp, pool: full.pool, proPool: full.proPool, imagePool: full.imagePool, imageProPool: full.imageProPool, free: summarizeModelStatuses((full.free as Array<Record<string, unknown>>) ?? []), pro: summarizeModelStatuses((full.pro as Array<Record<string, unknown>>) ?? []) }; } },
  { ...definitions['llm.models'], run: async (ctx, a) => { const full = await replayRoute(ctx, 'GET', '/llm/v1/models') as Record<string, unknown>; if (a.verbose === true) return full; const { data, ...rest } = full; return { ...rest, dataSummary: summarizeModelStatuses((data as Array<Record<string, unknown>>) ?? []) }; } },

  // ---- Dashboard token/cost usage ----
  routeReplayTool({ ...definitions['dashboard.usage'], method: 'GET', path: (a) => `/api/dashboard/usage?window=${encodeURIComponent(a.window != null ? str(a.window) : 'week')}` }),

  // ---- Saved dashboards: computed reads (metrics catalogue, resolved data, NL query) ----
  routeReplayTool({ ...definitions['dashboards.metrics'], method: 'GET', path: '/api/dashboards/metrics' }),
  routeReplayTool({ ...definitions['dashboards.data'], method: 'GET', path: (a) => `/api/dashboards/${idArg(a.dashboardId, 'dashboardId')}/data` }),
  routeReplayTool({ ...definitions['dashboards.query'], method: 'POST', path: '/api/dashboards/query', body: (a) => ({ question: str(a.question) }) }),

  // ---- Provider keys (remove a stored key; list already exists above) ----
  routeReplayTool({ ...definitions['provider_keys.remove'], method: 'DELETE', path: (a) => `/llm/provider-keys/${encodeURIComponent(str(a.provider))}` }),

  // ---- PMO: structure tree + composed rollup (computed reads) ----
  routeReplayTool({ ...definitions['pmo.tree'], method: 'GET', path: '/api/pmo/tree' }),
  { ...definitions['pmo.rollup'], run: (ctx, a) => { const kind = str(a.kind); const idPart = kind !== 'workspace' && a.id != null ? `&id=${encodeURIComponent(str(a.id))}` : ''; return replayRoute(ctx, 'GET', `/api/pmo/rollup?kind=${encodeURIComponent(kind)}${idPart}`); } },
  // ---- PMO: structure writes (Structure tab) — replay the real routes so the
  //       cycle check + cache-version bump + manager gate are the single source. ----
  routeReplayTool({ ...definitions['pmo.link_project'], method: 'PATCH', path: (a) => `/api/pmo/projects/${idArg(a.projectId, 'projectId')}/link`, body: (a) => ({ initiativeId: a.initiativeId != null ? str(a.initiativeId) : null }) }),
  routeReplayTool({ ...definitions['pmo.add_dependency'], method: 'POST', path: '/api/pmo/dependencies', body: (a) => ({ fromInitiativeId: str(a.fromInitiativeId), toInitiativeId: str(a.toInitiativeId) }) }),
  routeReplayTool({ ...definitions['pmo.remove_dependency'], method: 'DELETE', path: (a) => `/api/pmo/dependencies/${encodeURIComponent(str(a.id))}` }),

  // ---- Governance SOC 2: seed (bulk control-set generation) ----
  routeReplayTool({ ...definitions['governance_soc2.seed'], method: 'POST', path: '/api/governance/soc2/seed', body: () => ({}) }),

  // ---- Decks (board / CFO PowerPoint generation) ----
  routeReplayTool({ ...definitions['decks.list_templates'], method: 'GET', path: '/api/decks/templates' }),
  routeReplayTool({ ...definitions['decks.generate'], method: 'POST', path: '/api/decks/generate', body: (a) => ({ mode: 'generative', templateId: a.templateId != null ? str(a.templateId) : undefined, quarter: a.quarter != null ? str(a.quarter) : undefined, prompt: a.prompt != null ? str(a.prompt) : undefined }) }),
  routeReplayTool({ ...definitions['decks.fill_template'], method: 'POST', path: '/api/decks/generate', body: (a) => ({ mode: 'fill', templateId: str(a.templateId), quarter: a.quarter != null ? str(a.quarter) : undefined }) }),
  routeReplayTool({ ...definitions['decks.promote_template'], method: 'POST', path: '/api/decks/templates', body: (a) => ({ name: str(a.name), description: a.description != null ? str(a.description) : undefined, sourceKey: str(a.sourceKey) }) }),

  // ---- Board data import (bulk entry for board-deck datasets) ----
  routeReplayTool({ ...definitions['board_data.import_datasets'], method: 'GET', path: '/api/import/kinds' }),
  routeReplayTool({ ...definitions['board_data.import'], method: 'POST', path: (a) => `/api/import/${encodeURIComponent(str(a.dataset))}`, body: (a) => ({ rows: Array.isArray(a.rows) ? a.rows : [], dryRun: a.dryRun === true }) }),

  // ---- My sessions (the current user's own active sessions) ----
  routeReplayTool({ ...definitions['my_sessions.list'], method: 'GET', path: '/api/auth/sessions' }),
  routeReplayTool({ ...definitions['my_sessions.revoke'], method: 'POST', path: (a) => `/api/auth/sessions/${encodeURIComponent(str(a.sessionId))}/revoke`, body: () => ({}) }),
  routeReplayTool({ ...definitions['my_sessions.revoke_others'], method: 'POST', path: '/api/auth/sessions/revoke-others', body: () => ({}) }),

  // ---- Tenant-scoped: security (member sessions) — path built from ctx.tenantId ----
  routeReplayTool({ ...definitions['security.list_users'], method: 'GET', path: (_a, ctx) => `/api/tenants/${ctx.tenantId}/security/users` }),
  routeReplayTool({ ...definitions['security.get_user'], method: 'GET', path: (a, ctx) => `/api/tenants/${ctx.tenantId}/security/users/${encodeURIComponent(str(a.userId))}` }),
  routeReplayTool({ ...definitions['security.revoke_all_sessions'], method: 'POST', path: (a, ctx) => `/api/tenants/${ctx.tenantId}/security/users/${encodeURIComponent(str(a.userId))}/sessions/revoke-all`, body: () => ({}) }),

  // ---- Tenant-scoped: gateway API keys — path built from ctx.tenantId ----
  routeReplayTool({ ...definitions['api_keys.list'], method: 'GET', path: (_a, ctx) => `/api/tenants/${ctx.tenantId}/api-keys` }),
  routeReplayTool({ ...definitions['api_keys.mint'], method: 'POST', path: (_a, ctx) => `/api/tenants/${ctx.tenantId}/api-keys`, body: (a) => ({ name: str(a.name), allowedOrigins: Array.isArray(a.allowedOrigins) ? a.allowedOrigins.map(str) : undefined }) }),
  routeReplayTool({ ...definitions['api_keys.revoke'], method: 'DELETE', path: (a, ctx) => `/api/tenants/${ctx.tenantId}/api-keys/${encodeURIComponent(str(a.keyId))}` }),

  // ---- Gig Marketplace (0293): publish a work item as a hireable gig, evaluate
  //      proposals with AI, schedule review/interview meetings, and run the FTE
  //      Job-Posting flow. The Brain IDEATES in a chat, then publishes; it composes a
  //      "project grounded in OKRs" from projects.create + objectives.create +
  //      key_results.create (no dedicated tool needed for those). ----
  routeReplayTool({ ...definitions['marketplace.publish_ticket'], method: 'POST', path: '/api/marketplace/publish', body: (a) => ({ ticketId: idArg(a.ticketId, 'ticketId'), postingType: a.postingType != null ? str(a.postingType) : undefined, engagementType: a.engagementType != null ? str(a.engagementType) : undefined, requirements: a.requirements != null ? str(a.requirements) : undefined, discipline: a.discipline != null ? str(a.discipline) : undefined, specialty: a.specialty != null ? str(a.specialty) : undefined, experienceLevel: a.experienceLevel != null ? str(a.experienceLevel) : undefined, projectLength: a.projectLength != null ? str(a.projectLength) : undefined, rateMinCents: a.rateMinCents != null ? num(a.rateMinCents) : undefined, rateMaxCents: a.rateMaxCents != null ? num(a.rateMaxCents) : undefined, budgetTotalCents: a.budgetTotalCents != null ? num(a.budgetTotalCents) : undefined, visibility: a.visibility != null ? str(a.visibility) : undefined }) }),
  routeReplayTool({ ...definitions['marketplace.unpublish_ticket'], method: 'POST', path: '/api/marketplace/unpublish', body: (a) => ({ ticketId: idArg(a.ticketId, 'ticketId') }) }),
  routeReplayTool({ ...definitions['jobs.create'], method: 'POST', path: '/api/jobs', body: (a) => ({ title: str(a.title), description: a.description != null ? str(a.description) : undefined, requirements: a.requirements != null ? str(a.requirements) : undefined, discipline: a.discipline != null ? str(a.discipline) : undefined, specialty: a.specialty != null ? str(a.specialty) : undefined, skills: Array.isArray(a.skills) ? a.skills.map(str) : undefined, postingType: a.postingType != null ? str(a.postingType) : undefined, engagementType: a.engagementType != null ? str(a.engagementType) : undefined, experienceLevel: a.experienceLevel != null ? str(a.experienceLevel) : undefined, projectLength: a.projectLength != null ? str(a.projectLength) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined, rateMinCents: a.rateMinCents != null ? num(a.rateMinCents) : undefined, rateMaxCents: a.rateMaxCents != null ? num(a.rateMaxCents) : undefined, budgetTotalCents: a.budgetTotalCents != null ? num(a.budgetTotalCents) : undefined, sourceTicketId: a.sourceTicketId != null ? idArg(a.sourceTicketId, 'sourceTicketId') : undefined, visibility: a.visibility != null ? str(a.visibility) : undefined }) }),
  routeReplayTool({ ...definitions['jobs.list_mine'], method: 'GET', path: '/api/jobs/mine' }),
  routeReplayTool({ ...definitions['jobs.proposals'], method: 'GET', path: (a) => `/api/jobs/${encodeURIComponent(str(a.jobId))}/proposals` }),
  routeReplayTool({ ...definitions['proposals.evaluate'], method: 'POST', path: (a) => `/api/jobs/proposals/${encodeURIComponent(str(a.proposalId))}/evaluate`, body: () => ({}) }),
  routeReplayTool({ ...definitions['proposals.shortlist'], method: 'POST', path: (a) => `/api/jobs/proposals/${encodeURIComponent(str(a.proposalId))}/shortlist`, body: () => ({}) }),
  routeReplayTool({ ...definitions['proposals.decline'], method: 'POST', path: (a) => `/api/jobs/proposals/${encodeURIComponent(str(a.proposalId))}/decline`, body: (a) => ({ reason: a.reason != null ? str(a.reason) : undefined }) }),
  routeReplayTool({ ...definitions['meetings.schedule'], method: 'POST', path: '/api/meetings', body: (a) => ({ title: str(a.title), kind: a.kind != null ? str(a.kind) : undefined, scheduledAt: a.scheduledAt != null ? str(a.scheduledAt) : undefined, durationMinutes: a.durationMinutes != null ? num(a.durationMinutes) : undefined, ticketId: a.ticketId != null ? idArg(a.ticketId, 'ticketId') : undefined, jobId: a.jobId != null ? str(a.jobId) : undefined, engagementId: a.engagementId != null ? str(a.engagementId) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined }) }),
  routeReplayTool({ ...definitions['deliverables.evaluate'], method: 'POST', path: (a) => `/api/deliverables/${encodeURIComponent(str(a.deliverableId))}/evaluate`, body: () => ({}) }),
  routeReplayTool({ ...definitions['deliverables.set_status'], method: 'POST', path: (a) => `/api/deliverables/${encodeURIComponent(str(a.deliverableId))}/status`, body: (a) => ({ status: str(a.status) }) }),

  // ---- Platform error log (api_error_log) ----
  //  Builderforce's OWN caught + unhandled exceptions, written by
  //  reportCaughtError/reportUnhandledError from every route and service. This is
  //  the stream behind the superadmin Logs page; both surfaces share the
  //  errorLogQuery read model so filters and rollups cannot drift.
  //  NOT to be confused with `quality.*`/error_groups, which is the CUSTOMER's
  //  own product telemetry. These rows are cross-tenant, so every tool is
  //  superadmin-only (errorLogDb enforces it) and none is granted to an
  //  unattended cloud agent.
  {
    ...definitions['errors.summary'],
    run: async (ctx, a) => summarizeErrorLog(await errorLogDb(ctx), errorLogFilters(a)),
  },
  {
    ...definitions['errors.list'],
    run: async (ctx, a) => {
      const page = await queryErrorLog(await errorLogDb(ctx), {
        ...errorLogFilters(a),
        offset: a.offset != null ? num(a.offset) : 0,
      });
      // Stacks are multi-KB each; sending 50 of them would blow the context for
      // no gain. errors.get returns the full stack for the one that matters.
      return { ...page, errors: page.errors.map(({ stack, ...rest }) => ({ ...rest, hasStack: Boolean(stack) })) };
    },
  },
  {
    ...definitions['errors.get'],
    run: async (ctx, a) => getErrorLogEntry(await errorLogDb(ctx), idArg(a.id, 'id')),
  },
  {
    ...definitions['errors.sources'],
    run: async (ctx, a) => ({ sources: await listErrorLogSources(await errorLogDb(ctx), a.sinceHours != null ? num(a.sinceHours) : undefined) }),
  },
];

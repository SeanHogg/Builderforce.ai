/**
 * admin built-in tools — the `admin` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { getErrorLogEntry, listErrorLogSources, queryErrorLog, summarizeErrorLog } from '../../observability/errorLogQuery';
import { B, N, num, obj, S, str } from '../builtinToolSchema';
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
  routeReplayTool({ tool: 'connectors.actions', mutates: false, description: 'Every connected integration this tenant can call, with each action key and its parameters — the connector/action keys a workflow integration step must use (e.g. connector "twilio", action "send_sms").', parameters: obj({}), method: 'GET', path: '/api/connectors/actions' }),

  // ---- Workflow DEFINITIONS: write/run/import + computed reads not backed by a plain table op ----
  routeReplayTool({ tool: 'workflows.create', mutates: true, description: 'Create a workflow definition.', parameters: obj({ name: S, description: S, projectId: N }, ['name']), method: 'POST', path: '/api/workflow-definitions', body: (a) => ({ name: str(a.name), description: a.description != null ? str(a.description) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined }) }),
  routeReplayTool({ tool: 'workflows.update', mutates: true, description: 'Update a workflow definition (name/description/project).', parameters: obj({ id: S, name: S, description: S, projectId: N }, ['id']), method: 'PATCH', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}`, body: (a) => argPatch(a, { name: patchStr, description: patchStr, projectId: patchId }) }),
  routeReplayTool({ tool: 'workflows.remove', mutates: true, description: 'Delete a workflow definition.', parameters: obj({ id: S }, ['id']), method: 'DELETE', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}` }),
  routeReplayTool({ tool: 'workflows.run', mutates: true, description: 'Run a workflow on a target. runtime is "host" (pass agentHostId) or "cloud" (pass cloudAgentRef).', parameters: obj({ id: S, runtime: { type: 'string', enum: ['host', 'cloud'] }, agentHostId: N, cloudAgentRef: S }, ['id', 'runtime']), method: 'POST', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}/run`, body: (a) => ({ runtime: str(a.runtime), agentHostId: a.agentHostId != null ? idArg(a.agentHostId, 'agentHostId') : null, cloudAgentRef: a.cloudAgentRef != null ? str(a.cloudAgentRef) : null }) }),
  routeReplayTool({ tool: 'workflows.import_yaml', mutates: true, description: 'Create a workflow from a YAML/JSON document.', parameters: obj({ name: S, yaml: S }, ['name', 'yaml']), method: 'POST', path: '/api/workflow-definitions/import', body: (a) => ({ name: str(a.name), yaml: str(a.yaml) }) }),
  routeReplayTool({ tool: 'workflows.runs', mutates: false, description: 'Run history for a workflow definition.', parameters: obj({ id: S }, ['id']), method: 'GET', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}/runs` }),
  routeReplayTool({ tool: 'workflows.run_targets', mutates: false, description: 'Available run targets (agent hosts + cloud agents).', parameters: obj({}), method: 'GET', path: '/api/workflow-definitions/run-targets' }),
  routeReplayTool({ tool: 'workflows.triggers', mutates: false, description: 'Trigger activation state (webhook/schedule/rss/email) for a workflow.', parameters: obj({ id: S }, ['id']), method: 'GET', path: (a) => `/api/workflow-definitions/${encodeURIComponent(str(a.id))}/triggers` }),

  // ---- Workflow RUNS: graph (computed node/edge view) ----
  routeReplayTool({ tool: 'workflow_runs.graph', mutates: false, description: 'Get a workflow run’s node/edge graph for visualization.', parameters: obj({ id: S }, ['id']), method: 'GET', path: (a) => `/api/workflows/${encodeURIComponent(str(a.id))}/graph` }),

  // ---- Brain chat summarize (LLM call, not a table op) ----
  routeReplayTool({ tool: 'brain.summarize', mutates: true, description: 'Summarize a Brain chat and store the summary.', parameters: obj({ chatId: N }, ['chatId']), method: 'POST', path: (a) => `/api/brain/chats/${idArg(a.chatId, 'chatId')}/summarize`, body: () => ({}) }),

  // ---- LLM proxy: usage / health / models ----
  routeReplayTool({ tool: 'llm.usage', mutates: false, description: 'Token usage stats for the workspace.', parameters: obj({}), method: 'GET', path: '/llm/v1/usage' }),
  { tool: 'llm.health', mutates: false, description: 'Model availability rollup (counts by vendor + keyBound/available, plus any models on cooldown). Pass verbose:true for the full per-model free/pro arrays.', parameters: obj({ verbose: B }), run: async (ctx, a) => { const full = await replayRoute(ctx, 'GET', '/llm/v1/health') as Record<string, unknown>; if (a.verbose === true) return full; return { status: full.status, service: full.service, timestamp: full.timestamp, pool: full.pool, proPool: full.proPool, imagePool: full.imagePool, imageProPool: full.imageProPool, free: summarizeModelStatuses((full.free as Array<Record<string, unknown>>) ?? []), pro: summarizeModelStatuses((full.pro as Array<Record<string, unknown>>) ?? []) }; } },
  { tool: 'llm.models', mutates: false, description: 'Models available for the workspace plan: plan flags + a vendor/availability rollup of the pool. Pass verbose:true for the full per-model data array.', parameters: obj({ verbose: B }), run: async (ctx, a) => { const full = await replayRoute(ctx, 'GET', '/llm/v1/models') as Record<string, unknown>; if (a.verbose === true) return full; const { data, ...rest } = full; return { ...rest, dataSummary: summarizeModelStatuses((data as Array<Record<string, unknown>>) ?? []) }; } },

  // ---- Dashboard token/cost usage ----
  routeReplayTool({ tool: 'dashboard.usage', mutates: false, description: 'Token + cost usage split by source (cloud/on-prem/web), and by user/team/repo/project.', parameters: obj({ window: { type: 'string', enum: ['today', 'week', 'month'] } }), method: 'GET', path: (a) => `/api/dashboard/usage?window=${encodeURIComponent(a.window != null ? str(a.window) : 'week')}` }),

  // ---- Saved dashboards: computed reads (metrics catalogue, resolved data, NL query) ----
  routeReplayTool({ tool: 'dashboards.metrics', mutates: false, description: 'List the whitelisted metric keys a dashboard widget can chart.', parameters: obj({}), method: 'GET', path: '/api/dashboards/metrics' }),
  routeReplayTool({ tool: 'dashboards.data', mutates: false, description: 'Resolve every widget on a dashboard to its current value.', parameters: obj({ dashboardId: N }, ['dashboardId']), method: 'GET', path: (a) => `/api/dashboards/${idArg(a.dashboardId, 'dashboardId')}/data` }),
  routeReplayTool({ tool: 'dashboards.query', mutates: false, description: 'Ask a natural-language question; it is mapped deterministically to one whitelisted metric and answered.', parameters: obj({ question: S }, ['question']), method: 'POST', path: '/api/dashboards/query', body: (a) => ({ question: str(a.question) }) }),

  // ---- Provider keys (remove a stored key; list already exists above) ----
  routeReplayTool({ tool: 'provider_keys.remove', mutates: true, description: 'Remove a stored provider key.', parameters: obj({ provider: { type: 'string', enum: ['anthropic'] } }, ['provider']), method: 'DELETE', path: (a) => `/llm/provider-keys/${encodeURIComponent(str(a.provider))}` }),

  // ---- PMO: structure tree + composed rollup (computed reads) ----
  routeReplayTool({ tool: 'pmo.tree', mutates: false, description: 'The portfolio structure: portfolios ▸ initiatives ▸ linked projects (+ initiative dependency edges).', parameters: obj({}), method: 'GET', path: '/api/pmo/tree' }),
  { tool: 'pmo.rollup', mutates: false, description: 'Composed rollup (delivery + cost + DORA + OKR progress + per-portfolio / per-initiative breakdown) for one scope. kind="workspace" is the whole org (ignores id, returns byPortfolio + byInitiative); kind="portfolio"|"initiative"|"project" needs that id.', parameters: obj({ kind: { type: 'string', enum: ['workspace', 'portfolio', 'initiative', 'project'] }, id: S }, ['kind']), run: (ctx, a) => { const kind = str(a.kind); const idPart = kind !== 'workspace' && a.id != null ? `&id=${encodeURIComponent(str(a.id))}` : ''; return replayRoute(ctx, 'GET', `/api/pmo/rollup?kind=${encodeURIComponent(kind)}${idPart}`); } },
  // ---- PMO: structure writes (Structure tab) — replay the real routes so the
  //       cycle check + cache-version bump + manager gate are the single source. ----
  routeReplayTool({ tool: 'pmo.link_project', mutates: true, description: 'Link a project to a PMO initiative so its cost + delivery roll up under that initiative (pass initiativeId=null to UNLINK). This is the Structure-tab "link a project" action.', parameters: obj({ projectId: N, initiativeId: { type: ['string', 'null'] } }, ['projectId']), method: 'PATCH', path: (a) => `/api/pmo/projects/${idArg(a.projectId, 'projectId')}/link`, body: (a) => ({ initiativeId: a.initiativeId != null ? str(a.initiativeId) : null }) }),
  routeReplayTool({ tool: 'pmo.add_dependency', mutates: true, description: 'Add an initiative dependency edge: fromInitiativeId BLOCKS toInitiativeId (feeds the critical path). Rejected if it would create a cycle.', parameters: obj({ fromInitiativeId: S, toInitiativeId: S }, ['fromInitiativeId', 'toInitiativeId']), method: 'POST', path: '/api/pmo/dependencies', body: (a) => ({ fromInitiativeId: str(a.fromInitiativeId), toInitiativeId: str(a.toInitiativeId) }) }),
  routeReplayTool({ tool: 'pmo.remove_dependency', mutates: true, description: 'Remove an initiative dependency edge by its id.', parameters: obj({ id: S }, ['id']), method: 'DELETE', path: (a) => `/api/pmo/dependencies/${encodeURIComponent(str(a.id))}` }),

  // ---- Governance SOC 2: seed (bulk control-set generation) ----
  routeReplayTool({ tool: 'governance_soc2.seed', mutates: true, description: 'Seed the SOC 2 control set.', parameters: obj({}), method: 'POST', path: '/api/governance/soc2/seed', body: () => ({}) }),

  // ---- Decks (board / CFO PowerPoint generation) ----
  routeReplayTool({ tool: 'decks.list_templates', mutates: false, description: 'List available deck templates (built-in board + CFO decks, plus any uploaded custom .pptx templates).', parameters: obj({}), method: 'GET', path: '/api/decks/templates' }),
  routeReplayTool({ tool: 'decks.generate', mutates: true, description: 'Generate a Builderforce-branded board deck (PowerPoint) from this workspace\'s real data and return a download link. templateId picks the board deck (default) or CFO/DevFinOps deck; quarter is e.g. "2026-Q2".', parameters: obj({ templateId: S, quarter: S, prompt: S }), method: 'POST', path: '/api/decks/generate', body: (a) => ({ mode: 'generative', templateId: a.templateId != null ? str(a.templateId) : undefined, quarter: a.quarter != null ? str(a.quarter) : undefined, prompt: a.prompt != null ? str(a.prompt) : undefined }) }),
  routeReplayTool({ tool: 'decks.fill_template', mutates: true, description: 'Fill an UPLOADED custom .pptx template (templateId from decks.list_templates where fillable=true) IN PLACE with this workspace\'s data, preserving the original design.', parameters: obj({ templateId: S, quarter: S }, ['templateId']), method: 'POST', path: '/api/decks/generate', body: (a) => ({ mode: 'fill', templateId: str(a.templateId), quarter: a.quarter != null ? str(a.quarter) : undefined }) }),
  routeReplayTool({ tool: 'decks.promote_template', mutates: true, description: 'Promote an uploaded .pptx (pass its storage key as sourceKey) into a reusable custom deck template.', parameters: obj({ name: S, description: S, sourceKey: S }, ['name', 'sourceKey']), method: 'POST', path: '/api/decks/templates', body: (a) => ({ name: str(a.name), description: a.description != null ? str(a.description) : undefined, sourceKey: str(a.sourceKey) }) }),

  // ---- Board data import (bulk entry for board-deck datasets) ----
  routeReplayTool({ tool: 'board_data.import_datasets', mutates: false, description: 'List the record kinds that can be BULK-IMPORTED (the board-deck datasets) and their column specs: { kinds: [{ key, columns: [{ name, type, required, example? }] }] }.', parameters: obj({}), method: 'GET', path: '/api/import/kinds' }),
  routeReplayTool({ tool: 'board_data.import', mutates: true, description: 'Bulk-import rows into a record kind (e.g. headcount-events, rd-financials, support-tickets). `rows` is an array of objects whose keys match the kind columns (call board_data.import_datasets for the spec). Pass dryRun:true to validate without writing.', parameters: obj({ dataset: S, rows: { type: 'array', items: { type: 'object' } }, dryRun: { type: 'boolean' } }, ['dataset', 'rows']), method: 'POST', path: (a) => `/api/import/${encodeURIComponent(str(a.dataset))}`, body: (a) => ({ rows: Array.isArray(a.rows) ? a.rows : [], dryRun: a.dryRun === true }) }),

  // ---- My sessions (the current user's own active sessions) ----
  routeReplayTool({ tool: 'my_sessions.list', mutates: false, description: 'List the current user’s active sessions.', parameters: obj({}), method: 'GET', path: '/api/auth/sessions' }),
  routeReplayTool({ tool: 'my_sessions.revoke', mutates: true, description: 'Revoke one of my sessions.', parameters: obj({ sessionId: S }, ['sessionId']), method: 'POST', path: (a) => `/api/auth/sessions/${encodeURIComponent(str(a.sessionId))}/revoke`, body: () => ({}) }),
  routeReplayTool({ tool: 'my_sessions.revoke_others', mutates: true, description: 'Revoke all of my other sessions.', parameters: obj({}), method: 'POST', path: '/api/auth/sessions/revoke-others', body: () => ({}) }),

  // ---- Tenant-scoped: security (member sessions) — path built from ctx.tenantId ----
  routeReplayTool({ tool: 'security.list_users', mutates: false, description: 'List workspace members and their session/token counts.', parameters: obj({}), method: 'GET', path: (_a, ctx) => `/api/tenants/${ctx.tenantId}/security/users` }),
  routeReplayTool({ tool: 'security.get_user', mutates: false, description: 'Get a member’s active sessions.', parameters: obj({ userId: S }, ['userId']), method: 'GET', path: (a, ctx) => `/api/tenants/${ctx.tenantId}/security/users/${encodeURIComponent(str(a.userId))}` }),
  routeReplayTool({ tool: 'security.revoke_all_sessions', mutates: true, description: 'Log a member out of all sessions.', parameters: obj({ userId: S }, ['userId']), method: 'POST', path: (a, ctx) => `/api/tenants/${ctx.tenantId}/security/users/${encodeURIComponent(str(a.userId))}/sessions/revoke-all`, body: () => ({}) }),

  // ---- Tenant-scoped: gateway API keys — path built from ctx.tenantId ----
  routeReplayTool({ tool: 'api_keys.list', mutates: false, description: 'List the workspace’s gateway API keys (bfk_*).', parameters: obj({}), method: 'GET', path: (_a, ctx) => `/api/tenants/${ctx.tenantId}/api-keys` }),
  routeReplayTool({ tool: 'api_keys.mint', mutates: true, description: 'Mint a new gateway API key. The raw key is returned once — show it carefully.', parameters: obj({ name: S, allowedOrigins: { type: 'array', items: S } }, ['name']), method: 'POST', path: (_a, ctx) => `/api/tenants/${ctx.tenantId}/api-keys`, body: (a) => ({ name: str(a.name), allowedOrigins: Array.isArray(a.allowedOrigins) ? a.allowedOrigins.map(str) : undefined }) }),
  routeReplayTool({ tool: 'api_keys.revoke', mutates: true, description: 'Revoke a gateway API key.', parameters: obj({ keyId: S }, ['keyId']), method: 'DELETE', path: (a, ctx) => `/api/tenants/${ctx.tenantId}/api-keys/${encodeURIComponent(str(a.keyId))}` }),

  // ---- Gig Marketplace (0293): publish a work item as a hireable gig, evaluate
  //      proposals with AI, schedule review/interview meetings, and run the FTE
  //      Job-Posting flow. The Brain IDEATES in a chat, then publishes; it composes a
  //      "project grounded in OKRs" from projects.create + objectives.create +
  //      key_results.create (no dedicated tool needed for those). ----
  routeReplayTool({ tool: 'marketplace.publish_ticket', mutates: true, description: 'Publish a work item (a board ticket — e.g. a Product brief or a Design gig authored by the Product Manager / Designer agent) to the Gig Marketplace so freelancers can estimate, bid, and be hired. The scope (title/description → requirements) is derived from the ticket, so you can publish with just a ticketId. Optional: postingType (project_bid|design|fte), engagementType (fixed_bid|hourly|fte), a requirements override, discipline + specialty, experienceLevel (entry|intermediate|expert), projectLength (lt_1_month|1_3_months|3_6_months|gt_6_months|ongoing), visibility (public|private), and the money — rateMinCents/rateMaxCents for hourly work (a per-hour band) or budgetTotalCents for fixed-price work (a whole-job total); a total on hourly work is refused. Returns { jobId }.', parameters: obj({ ticketId: N, postingType: S, engagementType: S, requirements: S, discipline: S, specialty: S, experienceLevel: S, projectLength: S, rateMinCents: N, rateMaxCents: N, budgetTotalCents: N, visibility: S }, ['ticketId']), method: 'POST', path: '/api/marketplace/publish', body: (a) => ({ ticketId: idArg(a.ticketId, 'ticketId'), postingType: a.postingType != null ? str(a.postingType) : undefined, engagementType: a.engagementType != null ? str(a.engagementType) : undefined, requirements: a.requirements != null ? str(a.requirements) : undefined, discipline: a.discipline != null ? str(a.discipline) : undefined, specialty: a.specialty != null ? str(a.specialty) : undefined, experienceLevel: a.experienceLevel != null ? str(a.experienceLevel) : undefined, projectLength: a.projectLength != null ? str(a.projectLength) : undefined, rateMinCents: a.rateMinCents != null ? num(a.rateMinCents) : undefined, rateMaxCents: a.rateMaxCents != null ? num(a.rateMaxCents) : undefined, budgetTotalCents: a.budgetTotalCents != null ? num(a.budgetTotalCents) : undefined, visibility: a.visibility != null ? str(a.visibility) : undefined }) }),
  routeReplayTool({ tool: 'marketplace.unpublish_ticket', mutates: true, description: 'Remove a ticket’s gig from the Marketplace (closes its open posting and clears the hireable flag).', parameters: obj({ ticketId: N }, ['ticketId']), method: 'POST', path: '/api/marketplace/unpublish', body: (a) => ({ ticketId: idArg(a.ticketId, 'ticketId') }) }),
  routeReplayTool({ tool: 'jobs.create', mutates: true, description: 'Create a Marketplace job posting directly (not tied to a board ticket) — e.g. an FTE Job Posting (postingType:"fte") candidates interview for, or a standalone gig. For a gig derived from an existing work item, prefer marketplace.publish_ticket. requirements = the acceptance criteria a proposal is AI-evaluated against. Money follows the SHAPE: hourly work takes rateMinCents/rateMaxCents (a per-hour band), fixed-price work takes budgetTotalCents (a whole-job total) — sending a total on hourly work is refused. specialty is a sub-category of discipline. Passing sourceTicketId creates or REOPENS that ticket’s one posting rather than minting a second (same service as marketplace.publish_ticket).', parameters: obj({ title: S, description: S, requirements: S, discipline: S, specialty: S, skills: { type: 'array', items: S }, postingType: S, engagementType: S, experienceLevel: S, projectLength: S, projectId: N, rateMinCents: N, rateMaxCents: N, budgetTotalCents: N, sourceTicketId: N, visibility: S }, ['title']), method: 'POST', path: '/api/jobs', body: (a) => ({ title: str(a.title), description: a.description != null ? str(a.description) : undefined, requirements: a.requirements != null ? str(a.requirements) : undefined, discipline: a.discipline != null ? str(a.discipline) : undefined, specialty: a.specialty != null ? str(a.specialty) : undefined, skills: Array.isArray(a.skills) ? a.skills.map(str) : undefined, postingType: a.postingType != null ? str(a.postingType) : undefined, engagementType: a.engagementType != null ? str(a.engagementType) : undefined, experienceLevel: a.experienceLevel != null ? str(a.experienceLevel) : undefined, projectLength: a.projectLength != null ? str(a.projectLength) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined, rateMinCents: a.rateMinCents != null ? num(a.rateMinCents) : undefined, rateMaxCents: a.rateMaxCents != null ? num(a.rateMaxCents) : undefined, budgetTotalCents: a.budgetTotalCents != null ? num(a.budgetTotalCents) : undefined, sourceTicketId: a.sourceTicketId != null ? idArg(a.sourceTicketId, 'sourceTicketId') : undefined, visibility: a.visibility != null ? str(a.visibility) : undefined }) }),
  routeReplayTool({ tool: 'jobs.list_mine', mutates: false, description: 'List the Marketplace job postings this workspace created (with proposal counts).', parameters: obj({}), method: 'GET', path: '/api/jobs/mine' }),
  routeReplayTool({ tool: 'jobs.proposals', mutates: false, description: 'List the bids/proposals submitted on one of this workspace’s job postings.', parameters: obj({ jobId: S }, ['jobId']), method: 'GET', path: (a) => `/api/jobs/${encodeURIComponent(str(a.jobId))}/proposals` }),
  routeReplayTool({ tool: 'proposals.evaluate', mutates: true, description: 'Use AI to evaluate a submitted bid against the posting’s requirements (LLM-as-judge — grounded/faithfulness + relevance scoring), so you can compare bids objectively before shortlisting or hiring. Caches a 0..100 overall on the proposal and returns the full scores.', parameters: obj({ proposalId: S }, ['proposalId']), method: 'POST', path: (a) => `/api/jobs/proposals/${encodeURIComponent(str(a.proposalId))}/evaluate`, body: () => ({}) }),
  routeReplayTool({ tool: 'proposals.shortlist', mutates: true, description: 'Shortlist a candidate’s bid (moves it to the shortlisted stage and notifies them).', parameters: obj({ proposalId: S }, ['proposalId']), method: 'POST', path: (a) => `/api/jobs/proposals/${encodeURIComponent(str(a.proposalId))}/shortlist`, body: () => ({}) }),
  routeReplayTool({ tool: 'proposals.decline', mutates: true, description: 'Decline a bid/candidate with an optional courteous message (e.g. "we appreciate your time, but you weren’t selected this time"). The reason is sent to the candidate.', parameters: obj({ proposalId: S, reason: S }, ['proposalId']), method: 'POST', path: (a) => `/api/jobs/proposals/${encodeURIComponent(str(a.proposalId))}/decline`, body: (a) => ({ reason: a.reason != null ? str(a.reason) : undefined }) }),
  routeReplayTool({ tool: 'meetings.schedule', mutates: true, description: 'Schedule a meeting — including a REVIEW (go over a gig worker’s effort/estimate/understanding before accepting a bid) or an INTERVIEW (for an FTE Job Posting candidate) — tracked against the exact work item, posting, or engagement. kind: standup|planning|retrospective|adhoc|direct|interview|review. Pass scheduledAt (ISO) for a future meeting and ONE of ticketId / jobId / engagementId to link it.', parameters: obj({ title: S, kind: S, scheduledAt: S, durationMinutes: N, ticketId: N, jobId: S, engagementId: S, projectId: N }, ['title']), method: 'POST', path: '/api/meetings', body: (a) => ({ title: str(a.title), kind: a.kind != null ? str(a.kind) : undefined, scheduledAt: a.scheduledAt != null ? str(a.scheduledAt) : undefined, durationMinutes: a.durationMinutes != null ? num(a.durationMinutes) : undefined, ticketId: a.ticketId != null ? idArg(a.ticketId, 'ticketId') : undefined, jobId: a.jobId != null ? str(a.jobId) : undefined, engagementId: a.engagementId != null ? str(a.engagementId) : undefined, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : undefined }) }),
  routeReplayTool({ tool: 'deliverables.evaluate', mutates: true, description: 'Use AI to evaluate a hired worker’s presented proposal/deliverable against the published requirements (same LLM-as-judge as proposals.evaluate). Caches a 0..100 overall and returns the scores.', parameters: obj({ deliverableId: S }, ['deliverableId']), method: 'POST', path: (a) => `/api/deliverables/${encodeURIComponent(str(a.deliverableId))}/evaluate`, body: () => ({}) }),
  routeReplayTool({ tool: 'deliverables.set_status', mutates: true, description: 'Accept or request changes on a hired worker’s deliverable proposal. status: accepted|changes_requested.', parameters: obj({ deliverableId: S, status: S }, ['deliverableId', 'status']), method: 'POST', path: (a) => `/api/deliverables/${encodeURIComponent(str(a.deliverableId))}/status`, body: (a) => ({ status: str(a.status) }) }),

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
    tool: 'errors.summary', mutates: false,
    description: 'Answer-first rollup of the platform error log: how many exceptions in the window, how many became HTTP 500s, and the loudest source+operation faults ranked by volume. START HERE when asked "what is broken / what errors are we seeing" — then use errors.list to pull the evidence for one fault. Optional filters: sinceHours (e.g. 24), source, operation, path, handled, tenantId, q (substring), limit. Superadmin only.',
    parameters: obj({ sinceHours: N, source: S, operation: S, path: S, handled: B, tenantId: N, q: S, limit: N }),
    run: async (ctx, a) => summarizeErrorLog(await errorLogDb(ctx), errorLogFilters(a)),
  },
  {
    tool: 'errors.list', mutates: false,
    description: 'List raw platform error-log entries, newest first, with message, source, operation, request path, handled flag and sanitized context (stack traces are omitted — use errors.get for one entry\'s full stack). Filter by sinceHours, source, operation, path, handled (false = became an HTTP 500), tenantId or q (substring over source/operation/path/message). Superadmin only.',
    parameters: obj({ sinceHours: N, source: S, operation: S, path: S, handled: B, tenantId: N, q: S, limit: N, offset: N }),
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
    tool: 'errors.get', mutates: false,
    description: 'Get ONE platform error-log entry by id with its full stack trace and sanitized context — the drill-down after errors.summary/errors.list identifies the fault worth fixing. Superadmin only.',
    parameters: obj({ id: N }, ['id']),
    run: async (ctx, a) => getErrorLogEntry(await errorLogDb(ctx), idArg(a.id, 'id')),
  },
  {
    tool: 'errors.sources', mutates: false,
    description: 'List the distinct source modules present in the platform error log (optionally within the last sinceHours), so you can pick a valid `source` filter for errors.list / errors.summary. Superadmin only.',
    parameters: obj({ sinceHours: N }),
    run: async (ctx, a) => ({ sources: await listErrorLogSources(await errorLogDb(ctx), a.sinceHours != null ? num(a.sinceHours) : undefined) }),
  },
];

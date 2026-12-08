/**
 * Route group: the authenticated workspace — projects and tickets, the Manager, members, the
 * connected-account surfaces (mailbox, drive, ledger, social, ads), learning/xAPI, the insight
 * lenses and pricing, the remote MCP server, and the agent/runtime/audit routers.
 */
import type { RouteMountContext } from './appServices';
import { TaskType } from '../domain/shared/types';
import { createProjectRoutes } from '../presentation/routes/projectRoutes';
import { createTaskRoutes } from '../presentation/routes/taskRoutes';
import { createKanbanRoutes } from '../presentation/routes/kanbanRoutes';
import { createManagerRoutes } from '../presentation/routes/managerRoutes';
import { createVscodeRoutes } from '../presentation/routes/vscodeRoutes';
import { createMemberRoutes } from '../presentation/routes/memberRoutes';
import { createTenantRoutes } from '../presentation/routes/tenantRoutes';
import { createSegmentRoutes } from '../presentation/routes/segmentRoutes';
import { createEmbedRoutes } from '../presentation/routes/embedRoutes';
import { createGovernanceRoutes } from '../presentation/routes/governanceRoutes';
import { createTenantSkillRoutes } from '../presentation/routes/tenantSkillRoutes';
import { createObservabilityExportRoutes } from '../presentation/routes/observabilityExportRoutes';
import { createAgentOpsRoutes } from '../presentation/routes/agentOpsRoutes';
import { createProductRoutes } from '../presentation/routes/productRoutes';
import { createAgileRoutes } from '../presentation/routes/agileRoutes';
import { createMeetingRoutes } from '../presentation/routes/meetingRoutes';
import { createCalendarRoutes } from '../presentation/routes/calendarRoutes';
import { createMailboxRoutes } from '../presentation/routes/mailboxRoutes';
import { createDriveRoutes } from '../presentation/routes/driveRoutes';
import { createPayoutRoutes } from '../presentation/routes/payoutRoutes';
import { createTaxRoutes } from '../presentation/routes/taxRoutes';
import { createLedgerRoutes } from '../presentation/routes/ledgerRoutes';
import { createSocialRoutes } from '../presentation/routes/socialRoutes';
import { createAdsRoutes } from '../presentation/routes/adsRoutes';
import { createAdSetRoutes } from '../presentation/routes/adSetRoutes';
import { createMeasurementRoutes } from '../presentation/routes/measurementRoutes';
import { createLearningRoutes } from '../presentation/routes/learningRoutes';
import { createLrsCredentialRoutes } from '../presentation/routes/lrsCredentialRoutes';
import { createLrsRoutes } from '../presentation/routes/lrsRoutes';
import { createYouTubeRoutes } from '../presentation/routes/youtubeRoutes';
import { createRoiRoutes } from '../presentation/routes/roiRoutes';
import { createPmoRoutes } from '../presentation/routes/pmoRoutes';
import { createDiscoveryRoutes } from '../presentation/routes/discoveryRoutes';
import { createTimeRoutes } from '../presentation/routes/timeRoutes';
import { createInsightsRoutes } from '../presentation/routes/insightsRoutes';
import { createImportRoutes } from '../presentation/routes/importRoutes';
import { createAiImpactRoutes } from '../presentation/routes/aiImpactRoutes';
import { createAutonomyRoutes } from '../presentation/routes/autonomyRoutes';
import { createRunAnomalyRoutes } from '../presentation/routes/runAnomalyRoutes';
import { createCostMetricsRoutes } from '../presentation/routes/costMetricsRoutes';
import { createApiPricingRoutes } from '../presentation/routes/apiPricingRoutes';
import { createPricingRoutes } from '../presentation/routes/pricingRoutes';
import { createBenchmarkingRoutes } from '../presentation/routes/benchmarkingRoutes';
import { createRecommendationsRoutes } from '../presentation/routes/recommendationsRoutes';
import { createDevexRoutes } from '../presentation/routes/devexRoutes';
import { createDashboardsRoutes } from '../presentation/routes/dashboardsRoutes';
import { createDashboardPinsRoutes } from '../presentation/routes/dashboardPinsRoutes';
import { createFinopsRoutes } from '../presentation/routes/finopsRoutes';
import { createDeckRoutes } from '../presentation/routes/deckRoutes';
import { createExportRoutes } from '../presentation/routes/exportRoutes';
import { createAlertRoutes } from '../presentation/routes/alertRoutes';
import { createInnovationRoutes } from '../presentation/routes/innovationRoutes';
import { createBiRoutes } from '../presentation/routes/biRoutes';
import { createSeamRoutes } from '../presentation/routes/seamRoutes';
import { createMcpServerRoutes } from '../presentation/routes/mcpServerRoutes';
import { createTenantApiKeyRoutes } from '../presentation/routes/tenantApiKeyRoutes';
import { createMcpExtensionRoutes, createMcpOAuthCallbackRoutes } from '../presentation/routes/mcpExtensionRoutes';
import { createAgentRoutes, createSkillRoutes } from '../presentation/routes/agentRoutes';
import { createAgentRegistrationRoutes } from '../presentation/routes/agentRegistrationRoutes';
import { AgentRegistrationService } from '../application/agent/AgentRegistrationService';
import { createRuntimeRoutes } from '../presentation/routes/runtimeRoutes';
import { createAuditRoutes } from '../presentation/routes/auditRoutes';

export function mountWorkspaceAndInsightsRoutes(
  { app, db, projectService, taskService, runtimeService, brainService, tenantService, auditRepo, auditService }: RouteMountContext,
): void {
  // Protected endpoints (JWT injected by authMiddleware inside each router)
  app.route('/api/projects', createProjectRoutes(projectService, db));
  app.route('/api/tasks',    createTaskRoutes(taskService, db, runtimeService));
  app.route('/api/kanban',   createKanbanRoutes(db, async (args) => {
    // Materialize a participation-manifest work item as a child task (%-complete rollup).
    const child = await taskService.createTask({
      projectId: args.projectId, title: args.title, taskType: TaskType.TASK, parentTaskId: args.parentTaskId,
      assignedAgentRef: args.assignedAgentRef ?? null, assignedUserId: args.assignedUserId ?? null,
    }, args.tenantId);
    return { id: Number(child.id) };
  }));
  // The Manager surface owns an accountability CHAT (0376), so it needs the Brain
  // service — the chat is an ordinary Brain chat and the manager answers through the
  // ordinary addressed-agent reply loop, rather than a second conversation system.
  app.route('/api/manager',  createManagerRoutes(db, runtimeService, brainService));
  app.route('/api/vscode',   createVscodeRoutes(db, tenantService));
  app.route('/api/members',  createMemberRoutes(db));
  app.route('/api/tenants',  createTenantRoutes(tenantService, db));
  app.route('/api/segments', createSegmentRoutes(db));
  app.route('/api/embed',    createEmbedRoutes(db));
  app.route('/api/governance', createGovernanceRoutes(db));
  // The workspace's OWN skills (including agent-authored drafts). `/api/skills` is
  // already the built-in skill catalogue's read surface, so the tenant store gets
  // its own path rather than a second router competing for the same prefix.
  app.route('/api/workspace-skills', createTenantSkillRoutes(db));
  // Where a workspace sends its agent telemetry (OpenTelemetry collectors).
  app.route('/api/observability/exporters', createObservabilityExportRoutes(db));
  // Agent Ops: coordination (leases + blackboard), memory governance, rehearsal (0370-0372).
  app.route('/api/agent-ops',  createAgentOpsRoutes(db));
  app.route('/api/product',  createProductRoutes(db));
  app.route('/api/agile',    createAgileRoutes(db));
  // Live video/audio collaboration: meetings (WebRTC mesh + scheduling) and the
  // per-user calendar connections that back scheduling.
  app.route('/api/meetings', createMeetingRoutes(db));
  app.route('/api/calendar', createCalendarRoutes(db));
  // Connected mailboxes (Microsoft 365 / Gmail) — the inbox the canvas renders
  // and the identity a campaign can send from.
  app.route('/api/mailbox',  createMailboxRoutes(db));
  app.route('/api/drive',    createDriveRoutes(db));
  // Where an earner's money goes — the sixth connection port, same shape as the
  // two above it (consent or a typed credential, sealed, with a reconnect state).
  app.route('/api/payouts',  createPayoutRoutes(db));
  app.route('/api/tax',      createTaxRoutes(db));
  // Where the company's numbers COME FROM — the seventh port, and the one that
  // makes burn, cash and runway live over a book instead of over typing.
  app.route('/api/ledger',   createLedgerRoutes(db));
  // Connected social accounts — the feed the canvas renders and the accounts a
  // social campaign publishes to. Accounts themselves are connector connections,
  // so connecting one still happens through /api/connectors.
  app.route('/api/social',   createSocialRoutes(db));
  // Paid media and its measurement — the other two thirds of the CMO's surface.
  app.route('/api/ads',         createAdsRoutes(db));
  app.route('/api/ads',         createAdSetRoutes(db));
  // `/api/analytics` is TEAM performance; marketing measurement is its own surface.
  app.route('/api/measurement', createMeasurementRoutes(db));
  // Learning: paths (ordered `relations` edges over courses), prerequisites and
  // enrolment. The LRS's own key management shares the prefix — a caller should
  // not have to know the two were written as separate routers.
  app.route('/api/learning', createLearningRoutes(db));
  app.route('/api/learning', createLrsCredentialRoutes(db));
  // The xAPI endpoint itself is NOT under /api and NOT behind authMiddleware:
  // it is a standard, spoken by authoring tools that hold a Basic credential and
  // never a session. This prefix is the endpoint a customer pastes into them.
  app.route('/xapi',         createLrsRoutes(db));
  app.route('/api/youtube',  createYouTubeRoutes(db));
  app.route('/api/roi',      createRoiRoutes(db));
  app.route('/api/pmo',      createPmoRoutes(db));
  app.route('/api/discovery', createDiscoveryRoutes(db));
  app.route('/api/time',     createTimeRoutes(db));
  app.route('/api/insights',   createInsightsRoutes(db));
  // Record import — THE import surface (the /import page's guided wizard + bulk
  // file, and the Brain's board_data.* tools). Moved off /api/insights/import so
  // the contract has one home.
  app.route('/api/import',     createImportRoutes(db));
  // Additional insight lenses (each is its own router mounted on the same prefix;
  // Hono merges them — distinct subpaths, each carries its own authMiddleware).
  app.route('/api/insights',   createAiImpactRoutes(db));
  app.route('/api/insights',   createAutonomyRoutes(db));
  app.route('/api/insights',   createRunAnomalyRoutes(db));
  app.route('/api/cost',       createCostMetricsRoutes(db));
  // Public API price card (no auth): the pricing page's API tab and the docs read it.
  app.route('/api/pricing/api', createApiPricingRoutes());
  // Public plan pricing contract (no auth): prices + structured limits + credit examples.
  app.route('/api/pricing', createPricingRoutes(db));
  app.route('/api/insights',   createBenchmarkingRoutes(db));
  app.route('/api/insights',   createRecommendationsRoutes(db));
  app.route('/api/devex',      createDevexRoutes(db));
  app.route('/api/dashboards', createDashboardsRoutes(db));
  app.route('/api/dashboard-pins', createDashboardPinsRoutes(db));
  app.route('/api/finops',     createFinopsRoutes(db));
  app.route('/api/decks',      createDeckRoutes(db));
  app.route('/api/exports',    createExportRoutes());
  app.route('/api/alerts',     createAlertRoutes(db));
  app.route('/api/innovation', createInnovationRoutes(db));
  app.route('/api/bi',       createBiRoutes(db));
  // Cross-domain (channel-3) seams — server-to-server, scoped tenant API keys.
  app.route('/v1',           createSeamRoutes(db));
  // Builderforce as a standard remote MCP server (JSON-RPC 2.0 / Streamable HTTP,
  // stateless). This is the endpoint third-party MCP clients and marketplaces
  // (Anthropic Connectors, AWS AI Agents & Tools, Gemini Enterprise) consume; it
  // shares its catalog and dispatch with /v1/mcp/* via `mcpGateway`.
  app.route('/mcp',          createMcpServerRoutes());
  app.route('/api/tenants/:tenantId/api-keys', createTenantApiKeyRoutes(db));
  app.route('/api/tenants/:tenantId/mcp-extensions', createMcpExtensionRoutes(db));
  // PUBLIC — the redirect target every registered MCP server's authorization
  // server sends the browser back to. Authenticated by the signed `state`, not a
  // session (see mcpExtensionRoutes.ts's module doc).
  app.route('/api/mcp-oauth/callback', createMcpOAuthCallbackRoutes(db));
  app.route('/api/agents',   createAgentRoutes(db));
  app.route('/api/agent-registrations', createAgentRegistrationRoutes(new AgentRegistrationService(db, auditRepo)));
  app.route('/api/skills',   createSkillRoutes(db));
  app.route('/api/runtime',  createRuntimeRoutes(runtimeService, db));
  app.route('/api/audit',    createAuditRoutes(auditService));
}

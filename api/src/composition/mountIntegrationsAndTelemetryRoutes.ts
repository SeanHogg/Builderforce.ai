/**
 * Route group: approvals, telemetry and QA, the connected-integration catalogue and sources,
 * the enterprise-lens insight extensions, billing/credit surfaces, the Brain, search and teams.
 * Static segments are registered before the dynamic CRUD routers that would otherwise shadow them.
 */
import type { RouteMountContext } from './appServices';
import { integrationCredentialSecret } from '../application/integrations/integrationCredentialSecret';
import { createApprovalRoutes } from '../presentation/routes/approvalRoutes';
import { createApprovalRuleRoutes } from '../presentation/routes/approvalRuleRoutes';
import { createTelemetryRoutes } from '../presentation/routes/telemetryRoutes';
import { createQaRoutes } from '../presentation/routes/qaRoutes';
import { createRepoAnalysisRoutes } from '../presentation/routes/repoAnalysisRoutes';
import { createStudioVoiceCloneRoutes } from '../presentation/routes/studioVoiceCloneRoutes';
import { createVoiceProvenanceRoutes } from '../presentation/routes/voiceProvenanceRoutes';
import { createIntegrationCatalogRoutes } from '../presentation/routes/integrationCatalogRoutes';
import { createIntegrationRoutes } from '../presentation/routes/integrationRoutes';
import { createDataSourceRoutes } from '../presentation/routes/dataSourceRoutes';
import { createConnectorRoutes } from '../presentation/routes/connectorRoutes';
import { createTemplateRoutes } from '../presentation/routes/templateRoutes';
import { createContributorRoutes } from '../presentation/routes/contributorRoutes';
import { createDevTeamRoutes } from '../presentation/routes/devTeamRoutes';
import { createReportRoutes } from '../presentation/routes/reportRoutes';
import { createAnalyticsRoutes } from '../presentation/routes/analyticsRoutes';
import { createPromptLibraryRoutes } from '../presentation/routes/promptLibraryRoutes';
import { createEmpMetricsRoutes } from '../presentation/routes/empMetricsRoutes';
import { createMemberPersonaRoutes } from '../presentation/routes/memberPersonaRoutes';
import { createLensSnapshotRoutes } from '../presentation/routes/lensSnapshotRoutes';
import { createEmpFeatureRoutes } from '../presentation/routes/empFeatureRoutes';
import { createWorkforcePlanRoutes } from '../presentation/routes/workforcePlanRoutes';
import { createEmpFinopsRoutes } from '../presentation/routes/empFinopsRoutes';
import { createReleasesRoutes } from '../presentation/routes/releasesRoutes';
import { createPulseRoutes } from '../presentation/routes/pulseRoutes';
import { createCatalogAnalyticsRoutes } from '../presentation/routes/catalogAnalyticsRoutes';
import { createFactsRoutes } from '../presentation/routes/factsRoutes';
import { createPromptAnalyzerRoutes } from '../presentation/routes/promptAnalyzerRoutes';
import { createForecastRoutes } from '../presentation/routes/forecastRoutes';
import { MANAGED_AGENT_HOST_BASE_PATH, LEGACY_MANAGED_AGENT_HOST_PATHS, mountWithLegacyAliases } from '../presentation/middleware/legacyAlias';
import { createManagedAgentHostRoutes } from '../presentation/routes/managedAgentHostRoutes';
import { createCostForecastRoutes } from '../presentation/routes/costForecastRoutes';
import { createDashboardRoutes } from '../presentation/routes/dashboardRoutes';
import { createConsumptionRoutes } from '../presentation/routes/consumptionRoutes';
import { createPointsRoutes } from '../presentation/routes/pointsRoutes';
import { createPhoneRoutes } from '../presentation/routes/phoneRoutes';
import { createCreditPackRoutes } from '../presentation/routes/creditPackRoutes';
import { createApiBalanceRoutes } from '../presentation/routes/apiBalanceRoutes';
import { createSpawnRoutes } from '../presentation/routes/spawnRoutes';
import { createSourcingRoutes } from '../presentation/routes/sourcingRoutes';
import { createReviewRoutes } from '../presentation/routes/reviewRoutes';
import { createEvalRoutes } from '../presentation/routes/evalRoutes';
import { createDatasetRoutes } from '../presentation/routes/datasetRoutes';
import { createBrainRoutes } from '../presentation/routes/brainRoutes';
import { createTranslateRoutes } from '../presentation/routes/translateRoutes';
import { createWebSearchRoutes } from '../presentation/routes/webSearchRoutes';
import { createTeamMemoryRoutes } from '../presentation/routes/teamMemoryRoutes';
import { createWorkforceMemoryRoutes } from '../presentation/routes/workforceMemoryRoutes';
import { createWorkforceCanvasToolRoutes } from '../presentation/routes/workforceCanvasToolRoutes';
import { createWorkforceCrossHostRoutes } from '../presentation/routes/workforceCrossHostRoutes';
import { createCrossHostState } from '../application/workforce/crossHostState';
import { workforceCrossHostRepository } from '../infrastructure/repositories/WorkforceCrossHostRepository';
import { workforceAgentMemory } from '../application/memory/workforceAgentMemory';
import { workforceScopeAccess } from '../application/memory/workforceScopeAccess';
import { createPersonScoreRoutes } from '../presentation/routes/personScoreRoutes';
import { createTeamRoutes } from '../presentation/routes/teamRoutes';

export function mountIntegrationsAndTelemetryRoutes(
  { app, db, env, taskService, runtimeService, brainService }: RouteMountContext,
): void {
  app.route('/api/approvals',       createApprovalRoutes(db, runtimeService));
  app.route('/api/approval-rules',  createApprovalRuleRoutes(db));
  app.route('/api/telemetry',       createTelemetryRoutes(db));
  app.route('/api/qa',              createQaRoutes(db, taskService, runtimeService));
  app.route('/api/repo-analysis',   createRepoAnalysisRoutes(db, taskService));
  app.route('/api/studio/voice-clones', createStudioVoiceCloneRoutes(db));
  // Public: anyone holding a clip can ask whether (and under what consent) we made it.
  app.route('/api/voice/provenance',    createVoiceProvenanceRoutes(db));

  // Phase 6 — Dev Analytics & Team Intelligence
  // Public integration catalog — the projection the marketing page renders.
  // Registered FIRST so the literal `catalog` segment wins over `/:id` in the
  // authenticated router below.
  app.route('/api/integrations/catalog', createIntegrationCatalogRoutes(db));
  app.route('/api/integrations',    createIntegrationRoutes(db, integrationCredentialSecret(env)));
  // The canvas's read-only view of the SAME connected warehouses — list, schema,
  // and one bounded SELECT. Same credential store, same encryption secret.
  app.route('/api/data-sources',    createDataSourceRoutes(db, integrationCredentialSecret(env)));
  app.route('/api/connectors',      createConnectorRoutes(db));
  // Templates extend those two: a template IS a guided setup over the connector
  // catalogue that produces a workflow, so it is registered beside them.
  app.route('/api/templates',       createTemplateRoutes(db));
  app.route('/api/contributors',    createContributorRoutes(db));
  app.route('/api/dev-teams',       createDevTeamRoutes(db));
  app.route('/api/reports',         createReportRoutes(db));
  app.route('/api/analytics',       createAnalyticsRoutes(db));
  app.route('/api/prompts',         createPromptLibraryRoutes(db));
  // ── Insights-everywhere + enterprise-lens extensions (integration batch) ──
  app.route('/api/members',           createEmpMetricsRoutes(db));       // EMP-12..20 member metrics
  app.route('/api/member-personas',   createMemberPersonaRoutes(db));    // persona-role 2D RBAC
  app.route('/api/insights',          createLensSnapshotRoutes(db));     // annual-calendar lens snapshots
  app.route('/api/insights',          createEmpFeatureRoutes(db));       // cross-team benchmark, delay taxonomy, export
  app.route('/api/workforce/memory',  createWorkforceMemoryRoutes((requestEnv, tenantId) => workforceAgentMemory(requestEnv, db, tenantId), workforceScopeAccess(db))); // WC-G021 manifest agents' own memory
  app.route('/api/workforce',         createWorkforceCrossHostRoutes(() => createCrossHostState(workforceCrossHostRepository(db)))); // AE-G093 cross-host checkpoint + agent inbox (before the plan routes)
  app.route('/api/workforce/canvas-tool', createWorkforceCanvasToolRoutes(db)); // WC-G022 canvas agent tools on a board's persisted graph (headless/cloud runs)
  app.route('/api/workforce',         createWorkforcePlanRoutes(db));    // blended human+agent workforce planning
  app.route('/api/finops',            createEmpFinopsRoutes(db));        // R&D derived-vs-reported reconciliation
  app.route('/api/releases',          createReleasesRoutes(db));         // EMP-10a release picker
  app.route('/api/pulse',             createPulseRoutes(db));            // EMP-15 pulse survey
  app.route('/api/catalog-analytics', createCatalogAnalyticsRoutes(db)); // catalog adoption trends
  app.route('/api/facts',             createFactsRoutes(db));            // FACTS library
  app.route('/api/prompt-analyzer',   createPromptAnalyzerRoutes(db));   // prompt telemetry → improved version
  app.route('/api/insights',          createForecastRoutes(db));         // forecasting + anomaly lens
  mountWithLegacyAliases(app, MANAGED_AGENT_HOST_BASE_PATH, LEGACY_MANAGED_AGENT_HOST_PATHS, () => createManagedAgentHostRoutes(db));
  app.route('/api/cost-forecast',   createCostForecastRoutes(db));
  app.route('/api/dashboard',       createDashboardRoutes(db));
  app.route('/api/consumption',     createConsumptionRoutes(db));
  app.route('/api/points',          createPointsRoutes(db));
  app.route('/api/phone',           createPhoneRoutes(db));
  app.route('/api/credits',         createCreditPackRoutes(db));       // AI-credit packs + balance
  app.route('/api/api-balance',     createApiBalanceRoutes(db));       // API wallet: balance, top-up, auto-reload, statement
  app.route('/api/spawn',           createSpawnRoutes(db));            // Spawn — the Roblox game builder
  app.route('/api/sourcing',        createSourcingRoutes(db));
  app.route('/api/employers',       createReviewRoutes(db));
  app.route('/api/eval',            createEvalRoutes(db));
  app.route('/api/dataset',         createDatasetRoutes(db));
  app.route('/api/brain',     createBrainRoutes(brainService, db));
  app.route('/api/translate', createTranslateRoutes());           // PRD 42 E4 — cloud translation fallback
  // Owned web corpus: crawl/frontier/index administration plus authenticated search.
  app.route('/api/search',    createWebSearchRoutes(db));
  // Order matters: the team-memory mesh lives at the static /api/teams/memory and
  // MUST be registered before the Workforce Teams CRUD, whose GET /:id would
  // otherwise match "memory" as an id and shadow it (Hono runs the first-
  // registered matching handler — verified, static is NOT auto-prioritized).
  app.route('/api/teams/memory', createTeamMemoryRoutes(db));
  // WS22 person scores (§D14) — static `/people` segment registered before the
  // `/api/teams` CRUD so `GET /:id/people` is not shadowed by `GET /:id`.
  app.route('/api/teams/:id/people', createPersonScoreRoutes(db));
  app.route('/api/teams',        createTeamRoutes(db));
}

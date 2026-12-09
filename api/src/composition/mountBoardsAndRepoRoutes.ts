/**
 * Route group: Cloud Agent Boards, migration/import, product quality and feedback, repositories,
 * agent assignment, security/incident/monitoring, knowledge and the creation-listing marketplace.
 */
import type { RouteMountContext } from './appServices';
import { createBoardRoutes } from '../presentation/routes/boardRoutes';
import { createBoardBudgetRoutes } from '../presentation/routes/boardBudgetRoutes';
import { createPeopleRoutes } from '../presentation/routes/peopleRoutes';
import { createBoardConnectionRoutes } from '../presentation/routes/boardConnectionRoutes';
import { createBoardWebhookRoutes } from '../presentation/routes/boardWebhookRoutes';
import { createMigrationRoutes } from '../presentation/routes/migrationRoutes';
import { createQualityRoutes } from '../presentation/routes/qualityRoutes';
import { createFeedbackRoutes } from '../presentation/routes/feedbackRoutes';
import { createRepoRoutes } from '../presentation/routes/repoRoutes';
import { createAgentRuntimeRoutes } from '../presentation/routes/agentRuntimeRoutes';
import { createGitProxyRoutes } from '../presentation/routes/gitProxyRoutes';
import { AGENT_ASSIGNMENT_BASE_PATH, LEGACY_AGENT_ASSIGNMENT_PATHS, mountWithLegacyAliases } from '../presentation/middleware/legacyAlias';
import { createAgentAssignmentRoutes } from '../presentation/routes/agentAssignmentRoutes';
import { createSecurityReviewRoutes } from '../presentation/routes/securityReviewRoutes';
import { createIncidentRoutes } from '../presentation/routes/incidentRoutes';
import { createMonitoringRoutes } from '../presentation/routes/monitoringRoutes';
import { createKnowledgeRoutes } from '../presentation/routes/knowledgeRoutes';
import { createCollabRoutes } from '../presentation/routes/collabRoutes';
import { createAssetRoutes } from '../presentation/routes/assetRoutes';
import { createKnowledgeMarketRoutes } from '../presentation/routes/knowledgeMarketRoutes';
import { createCreationListingRoutes, createPublicListingRoutes } from '../presentation/routes/creationListingRoutes';
import { createStageSandboxRoutes } from '../presentation/routes/stageSandboxRoutes';

export function mountBoardsAndRepoRoutes(
  { app, db, env, taskService, runtimeService }: RouteMountContext,
): void {
  // Cloud Agent Boards
  app.route('/api/boards',            createBoardRoutes(db));
  app.route('/api/boards',            createBoardBudgetRoutes(db));
  app.route('/api/people',            createPeopleRoutes(db));
  app.route('/api/board-connections', createBoardConnectionRoutes(db));
  app.route('/api/board-webhooks',    createBoardWebhookRoutes(db));
  // Platform migration / import wizard (Jira/Monday/Rally/GitLab/Bitbucket → BF).
  app.route('/api/migrations',        createMigrationRoutes(db, env));
  // Product Quality / error observability (tenant JWT) — error groups + fix dispatch.
  app.route('/api/quality',           createQualityRoutes(db, taskService, runtimeService));
  app.route('/api/feedback',          createFeedbackRoutes(db));
  app.route('/api/repos',             createRepoRoutes(db));
  app.route('/api/agent-runtime',     createAgentRuntimeRoutes(db));
  app.route('/api/git-proxy',         createGitProxyRoutes(db));
  // `/api/project-agents` is the pre-1265 project-staffing path, now a deprecated alias of
  // the ONE assignment router (project staffing is `scope = 'project'`).
  mountWithLegacyAliases(app, AGENT_ASSIGNMENT_BASE_PATH, LEGACY_AGENT_ASSIGNMENT_PATHS, () => createAgentAssignmentRoutes(db));
  app.route('/api/security',          createSecurityReviewRoutes(db));
  app.route('/api/incidents',         createIncidentRoutes(db));
  app.route('/api/monitoring',        createMonitoringRoutes(db));
  app.route('/api/knowledge',         createKnowledgeRoutes(db));
  // Real-time co-editing (Yjs over CollaborationRoomDO). One route, because
  // y-websocket appends the room name to the base URL: /api/collab/<scope>:<id>.
  app.route('/api/collab',            createCollabRoutes(db));
  // The platform asset pipeline (upload → tenant-scoped R2 → URL). `/api/brain/upload`
  // is the same handlers under the Brain's historical name, for published clients.
  app.route('/api/assets',            createAssetRoutes());
  app.route('/api/knowledge-market',  createKnowledgeMarketRoutes(db)); // PUBLIC browse (logged-out)

  // The Stage Sandbox container's callbacks (run token only, AUTH-G024). Its OWN prefix, never under
  // `/api/creation-listings`: a listing slug is user-chosen, so a `sandbox` slug would otherwise be
  // shadowed by this router and unreachable for buyers. A regression test pins the separation.
  app.route('/api/stage-sandbox-runs', createStageSandboxRoutes(db));

  // Selling what you built on the canvas. Two mounts because they are two auth
  // models: publishing/earning/paying out needs the workspace token, while browse,
  // detail and LAUNCH are public — a marketplace whose products only run after a
  // sign-up is a catalogue of screenshots.
  app.route('/api/creation-listings', createCreationListingRoutes(db));
  app.route('/api/listings',          createPublicListingRoutes(db)); // PUBLIC browse + launch
}

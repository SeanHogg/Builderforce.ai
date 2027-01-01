/**
 * Route group: the IDE and compile surfaces, the developer portal, realizations, and every
 * project-scoped router (backend, game, evermind, facts, knowledge, run context), plus the
 * run-loop governance gates and tenant marketing.
 */
import type { RouteMountContext } from './appServices';
import { createIdeRoutes } from '../presentation/routes/ideRoutes';
import { createIdeDatasetBuildRoutes } from '../presentation/routes/ideDatasetBuildRoutes';
import { createIdeTrainingRoutes } from '../presentation/routes/ideTrainingRoutes';
import { createCompileRoutes } from '../presentation/routes/compileRoutes';
import { createDeveloperRoutes } from '../presentation/routes/developerRoutes';
import { createChallengeRoutes } from '../presentation/routes/challengeRoutes';
import { createRealizationMeasureRoutes } from '../presentation/routes/realizationMeasureRoutes';
import { createRealizationRoutes } from '../presentation/routes/realizationRoutes';
import { createProjectBackendRoutes } from '../presentation/routes/projectBackendRoutes';
import { createProjectServerConversionRoutes } from '../presentation/routes/projectServerConversionRoutes';
import { createGameRoutes } from '../presentation/routes/gameRoutes';
import { createIdeProjectRoutes } from '../presentation/routes/ideProjectRoutes';
import { createIdeAiRoutes } from '../presentation/routes/ideAiRoutes';
import { createEvermindModelRoutes } from '../presentation/routes/evermindModelRoutes';
import { createModelArtifactRoutes } from '../presentation/routes/modelArtifactRoutes';
import { createArtifactUploadRoutes } from '../presentation/routes/artifactUploadRoutes';
import { createCreativeRoutes } from '../presentation/routes/creativeRoutes';
import { createProjectEvermindRoutes } from '../presentation/routes/projectEvermindRoutes';
import { agentHostDoor } from '../presentation/middleware/frontDoor';
import { createProjectFactsRoutes } from '../presentation/routes/projectFactsRoutes';
import { createProjectBlueprintRoutes } from '../presentation/routes/projectBlueprintRoutes';
import { createProjectWorldReplayRoutes } from '../presentation/routes/worldReplayRoutes';
import { createRunDeltaRoutes } from '../presentation/routes/runDeltaRoutes';
import { createProjectMediaRoutes } from '../presentation/routes/projectMediaRoutes';
import { createProjectKnowledgeRoutes } from '../presentation/routes/projectKnowledgeRoutes';
import { createRunContextRoutes } from '../presentation/routes/runContextRoutes';
import { createAgentGovernanceRoutes } from '../presentation/routes/agentGovernanceRoutes';
import { createStudioRoutes } from '../presentation/routes/studioWeightRoutes';
import { createSiteManageRoutes } from '../presentation/routes/siteManageRoutes';
import { createGrowthRoutes } from '../presentation/routes/campaignRoutes';

export function mountProjectsAndIdeRoutes(
  { app, db, projectService, runtimeService }: RouteMountContext,
): void {
  // Own Model (docs/specs/own-model.md §4): `POST /api/ide/datasets/build` from any dataset source.
  app.route('/api/ide',       createIdeDatasetBuildRoutes());
  // Training-job writes, the notebook executor and its job-token doors (application/training).
  // Mounted BEFORE ideRoutes, whose blanket session gate would refuse a notebook's job token.
  app.route('/api/ide',       createIdeTrainingRoutes());
  app.route('/api/ide',       createIdeRoutes());
  app.route('/api/compile',   createCompileRoutes(db, runtimeService));
  // The Developer Portal (PRD 24). A publisher registers, ships a versioned
  // package, and any tenant installs it under a scope grant. An installed
  // `connector` package joins the tenant's catalog through `connectorRegistry`,
  // which is what makes it callable by agents and workflows without any consumer
  // learning that a marketplace exists.
  app.route('/api/developer', createDeveloperRoutes(db));
  // Paste a brief (a contest, an RFP, a hackathon prompt) → extracted requirements,
  // a matched blueprint, a plan, and — on an explicit second call — a built project.
  app.route('/api/challenges', createChallengeRoutes(db, runtimeService));
  // Idea → REAL. Eight proof forms (demo video, clickable prototype, smoke test,
  // wizard-of-oz, proof of concept, pilot, phone line, live system), each built,
  // published to a URL and wired to its own forms. See application/realization.
  // BEFORE the realization router: `/journey-signal` must not be read as `/:id` (PRD 33 S4d).
  app.route('/api/realizations', createRealizationMeasureRoutes(db));
  app.route('/api/realizations', createRealizationRoutes(db, runtimeService));
  // Operating a project's server-side half: hosting strategy, live handlers, the
  // per-project secret vault, and the inbound-delivery log.
  app.route('/api/projects',  createProjectBackendRoutes(db));
  // Converting a hand-written Express/Hono server into those handlers (HOST-G015).
  app.route('/api/projects',  createProjectServerConversionRoutes(db));
  // Shipping a canvas-authored game to somewhere it can actually be PLAYED: a
  // sandboxed frame, an installable web app on a phone, a real APK or iOS build,
  // or a Roblox place. See application/game/gameTarget.ts.
  app.route('/api/projects',  createGameRoutes(db));
  app.route('/api/ide-projects', createIdeProjectRoutes(projectService, db));
  app.route('/api/ai',        createIdeAiRoutes(projectService));
  app.route('/api/studio/models', createEvermindModelRoutes(db));
  // Own Model (docs/specs/own-model.md §4): artifacts of any format and their registration —
  // `/models/artifacts*` and `/tenant-models/:slug/artifact`. Auth is per route (mounted at `/api`).
  app.route('/api',           createModelArtifactRoutes(db));
  // The chunked door for files too large for one request: `/models/artifacts/uploads*`.
  app.route('/api',           createArtifactUploadRoutes(db));
  // Creative generation — the generator Canvas's `creative.*` capabilities name.
  // Geometry kinds are authored as a parametric spec and evaluated server-side;
  // text kinds are authored directly and shape-checked. Free pool only.
  app.route('/api/creative', createCreativeRoutes());
  app.route('/api/projects',  createProjectEvermindRoutes(db));
  app.route('/api/agent/projects', createProjectEvermindRoutes(db, agentHostDoor(db)));
  app.route('/api/projects',  createProjectFactsRoutes(db));
  // PRD 31 §W9 phase 5: the detected AppBlueprint, read by the run loop's target choice.
  app.route('/api/projects',  createProjectBlueprintRoutes(db));
  // What really happened in a project, as Agent World events.
  app.route('/api/projects',  createProjectWorldReplayRoutes(db));
  // PRD 41 §C14: what each agent run changed, per repository — `/projects/:projectId/run-deltas`
  // and `/run-deltas/:runId`. Auth is per route (the router is mounted at `/api`).
  app.route('/api',           createRunDeltaRoutes(db));
  // The images and clips generated for a project — Studio's Media panel.
  app.route('/api/projects',  createProjectMediaRoutes(db));
  app.route('/api/agent/projects', createProjectFactsRoutes(db, agentHostDoor(db)));
  // The knowledge graph (PRD 38 §4.8) — the same two front doors as project facts.
  app.route('/api/projects',  createProjectKnowledgeRoutes(db));
  app.route('/api/agent/projects', createProjectKnowledgeRoutes(db, agentHostDoor(db)));
  // The ONE run-context source every prompt-assembly surface consumes (the cloud engine
  // in-process; VS Code and the on-prem runner over HTTP). ONE router on both paths —
  // `hostOrTenantAuth` already accepts either a tenant JWT or an agent-host API key, so
  // the two callers' path conventions do not need two handlers.
  app.route('/api/projects',  createRunContextRoutes(db));
  app.route('/api/agent/projects', createRunContextRoutes(db));
  // Tenant-level governance gates for the on-prem runs that have no dispatch payload
  // (channel replies, cron jobs): host-key door, the same cached resolver dispatch uses.
  app.route('/api/agent/governance', createAgentGovernanceRoutes(db));
  app.route('/api/studio',    createStudioRoutes());

  // Owner-side control of a published site: custom domain, form collections and
  // their submissions, and the traffic rollup (migration 0412).
  app.route('/api/projects',  createSiteManageRoutes(db));
  // Tenant marketing — audiences, verified senders, campaigns, sending. Mounted
  // at /api/growth, NOT /api/marketing: that prefix already belongs to our own
  // marketing-site visitor telemetry (marketingRoutes.ts), whose `/track`
  // endpoint is deliberately anonymous and must not inherit this router's
  // authMiddleware.
  app.route('/api/growth', createGrowthRoutes(db));
}

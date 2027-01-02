/**
 * Route group: the LLM gateway, the marketplaces (agents, freelancers, sales, messaging, earnings),
 * offline sync, LTI and the anonymous guest surface. Mounted first; the order inside is preserved.
 */
import type { RouteMountContext } from './appServices';
import { createVideoRoutes } from '../presentation/routes/videoRoutes';
import { createLlmRoutes } from '../presentation/routes/llmRoutes';
import { createTenantModelRoutes } from '../presentation/routes/tenantModelRoutes';
import { createLlmRatingRoutes } from '../presentation/routes/llmRatingRoutes';
import { createSemanticCacheRoutes } from '../presentation/routes/semanticCacheRoutes';
import { createBackendRuntimeRoutes } from '../presentation/routes/backendRuntimeRoutes';
import { forwardToCanonical } from '../presentation/middleware/legacyAlias';
import { createMarketplaceRoutes } from '../presentation/routes/marketplaceRoutes';
import { createWorkforceRoutes } from '../presentation/routes/workforceRoutes';
import { createFreelancerRoutes, createEngagementRoutes } from '../presentation/routes/freelancerRoutes';
import { createDisputeRoutes } from '../presentation/routes/disputeRoutes';
import { createEarningsRoutes, createWithdrawalMethodRoutes } from '../presentation/routes/earningsRoutes';
import { createSalesRoutes } from '../presentation/routes/salesRoutes';
import { createMessageRoutes } from '../presentation/routes/messageRoutes';
import { createActivityRoutes } from '../presentation/routes/activityRoutes';
import { registerBulkEntityPort } from '../application/collections/bulkEntityPorts';
import { createSessionBulkPort } from '../application/creation/sessionBulkPort';
import { createCollectionBulkRoutes } from '../presentation/routes/collectionBulkRoutes';
import { authMiddleware } from '../presentation/middleware/authMiddleware';
import { sessionWorkFor } from './sessionWorkFor';
import { SYNC_ROUTE_BASE, createSyncRoutes } from '../presentation/routes/syncRoutes';
import { syncStoresFor } from '../application/sync/syncStoresFor';
import { createLtiRoutes } from '../presentation/routes/ltiRoutes';
import { createLtiRegistrationRoutes } from '../presentation/routes/ltiRegistrationRoutes';
import { createGuestRoutes } from '../presentation/routes/guestRoutes';

export function mountLlmAndMarketplaceRoutes(
  { app, db, guestChatService, guestPromptService, platformBroadcastService }: RouteMountContext,
): void {
  // builderforceLLM — OpenAI-compatible multi-vendor LLM proxy (tenant or agentHost API key auth)
  // Video generation + server movie render — async media jobs (see videoRoutes.ts).
  // Mounted before the generic gateway so `/llm/v1/videos/*` resolves here.
  app.route('/llm/v1/videos', createVideoRoutes());
  app.route('/llm', createLlmRoutes());

  // Tenant "LLM" objects — named, reusable model configs selectable anywhere by
  // the ref `tenant_model:<slug>` (cloud agents, on-prem hosts, the Designer Brain).
  app.route('/api/llm/models', createTenantModelRoutes(db));

  // Human ratings of model output (migration 0468) — the thumbs every chat surface
  // shows, filed against (action / MCP tool) × model so the learned router can tell
  // which model is actually good at which kind of work.
  app.route('/api/llm/ratings', createLlmRatingRoutes(db));

  // Shared (L2) semantic response cache — the web app and the agent runtime both
  // query it so a paraphrased answer from one surface is reusable by the other.
  app.route('/v1/semantic-cache', createSemanticCacheRoutes());

  // The callback surface a self-hosted backend uses. Authenticated by the same
  // tenant API key its model calls carry, NOT by a user JWT — the caller is a
  // Lambda / Cloud Run / Function App, not a browser.
  app.route('/api/backend-runtime', createBackendRuntimeRoutes(db));

  // Marketplace (no JWT required for read, required for write)
  // Its old auth doors are aliases of the ONE web auth flow — same gates, same
  // session row, same rate limit — never a second register/login implementation.
  app.post('/marketplace/auth/register', forwardToCanonical(app, '/api/auth/web/register'));
  app.post('/marketplace/auth/login',    forwardToCanonical(app, '/api/auth/web/login'));
  app.get('/marketplace/auth/me',        forwardToCanonical(app, '/api/auth/me'));
  app.route('/marketplace', createMarketplaceRoutes(db));

  // Public workforce registry (browse published agents without login)
  app.route('/api/workforce', createWorkforceRoutes());

  // Freelance worker marketplace: for-hire human profiles (public browse without
  // login for public profiles), cross-tenant engagements (hire/interview/terminate),
  // and the activity-signal → billable-timecard pipeline.
  app.route('/api/freelancers', createFreelancerRoutes());
  app.route('/api/sales', createSalesRoutes(db));
  // Person-to-person messaging (the sales hub's communication channel). Sits
  // beside /api/sales rather than inside it because the threads are the kernel's,
  // not the CRM's — sales is only the first audience with a reason to use them.
  app.route('/api/messages', createMessageRoutes(db));
  app.route('/api/engagements', createEngagementRoutes(db));

  // Escrow mediation — the CLIENT's and the mediator's half (tenant JWT). The
  // freelancer's half is `/api/engagements/mine/disputes` under the web JWT, because a
  // for-hire account belongs to no workspace and has no tenant token to present.
  app.route('/api/disputes', createDisputeRoutes(db));

  // A person's own statement and where their money goes. Web JWT, deliberately:
  // `/api/payouts` is behind the tenant token and was therefore unreachable for exactly
  // the for-hire accounts it exists for. Both doors end up in the same `connections`
  // rows via `PayoutAccountService`.
  app.route('/api/earnings', createEarningsRoutes(db));
  app.route('/api/withdrawal-methods', createWithdrawalMethodRoutes(db));
  app.route('/api/activity', createActivityRoutes(db));
  // PRD 47 — ONE bulk endpoint for every Collection surface:
  // POST /api/collections/:entity/bulk { action, ids, targetId?, dryRun? }.
  // Auth + tenant are the authenticated JWT context (D2); the body carries no tenant.
  app.use('/api/collections/*', authMiddleware);
  registerBulkEntityPort(createSessionBulkPort(sessionWorkFor));
  app.route('/api/collections', createCollectionBulkRoutes());
  // Offline-first batch sync (G15–G18): push receipts + cursor pulls. The Drizzle
  // adapter binds the named importers to each event's own transaction.
  app.route(SYNC_ROUTE_BASE, createSyncRoutes(syncStoresFor));
  // LTI 1.3: the LMS-facing half of the teaching vocabulary — a signed launch, the
  // roster coming in through NRPS and marks going back through AGS. Unauthenticated
  // by design: every endpoint authenticates the PLATFORM cryptographically rather
  // than carrying a Builderforce session, which is what an LMS launch is.
  // The authenticated admin surface sits on its OWN path, not under /api/lti:
  // that tree takes signed launches from a platform with no session, and hanging
  // a manager-gated CRUD off the same mount is one middleware-ordering mistake
  // away from either breaking launches or exposing registrations.
  app.route('/api/lti', createLtiRoutes(db));
  app.route('/api/lti-registrations', createLtiRegistrationRoutes(db));

  // Anonymous guest routes must precede the generic `/api/:domain/...` router
  // below. That router installs auth middleware at its mount root, so registering
  // it first intercepts `/api/guest/*` before route-shape validation and turns
  // room creation, invite joins, and WebSocket upgrades into tenant-auth 401s.
  app.route('/api/guest', createGuestRoutes(guestChatService, guestPromptService, platformBroadcastService));
}

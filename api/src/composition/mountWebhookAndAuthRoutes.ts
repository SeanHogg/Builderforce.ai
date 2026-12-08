/**
 * Route group: inbound webhooks and ingest (payments, git hosts, CI, quality, feedback), then the
 * public auth doors and the agent-host / assignment surface that follows them.
 */
import type { RouteMountContext } from './appServices';
import { createWebhookRoutes } from '../presentation/routes/webhookRoutes';
import { createGitHubWebhookRoutes } from '../presentation/routes/githubWebhookRoutes';
import { createGitHubActionsRoutes } from '../presentation/routes/githubActionsRoutes';
import { createCspReportRoutes } from '../presentation/routes/cspReportRoutes';
import { createPreviewResourceRoutes } from '../presentation/routes/previewResourceRoutes';
import { createWorkerPolicyRoutes } from '../presentation/routes/workerPolicyRoutes';
import { createDeployRoutes } from '../presentation/routes/deployRoutes';
import { createGitLabWebhookRoutes } from '../presentation/routes/gitlabWebhookRoutes';
import { createBitbucketWebhookRoutes } from '../presentation/routes/bitbucketWebhookRoutes';
import { createWorkflowTriggerRoutes } from '../presentation/routes/workflowTriggerRoutes';
import { createQualityIngestRoutes } from '../presentation/routes/qualityIngestRoutes';
import { createFeedbackIngestRoutes } from '../presentation/routes/feedbackIngestRoutes';
import { createFeedbackWebhookRoutes } from '../presentation/routes/feedbackWebhookRoutes';
import { createPendingPromptRoutes } from '../presentation/routes/pendingPromptRoutes';
import { createAuthRoutes } from '../presentation/routes/authRoutes';
import { createNewsletterRoutes } from '../presentation/routes/newsletterRoutes';
import { createPrivacyRoutes } from '../presentation/routes/privacyRoutes';
import { createOAuthRoutes } from '../presentation/routes/oauthRoutes';
import { createPasskeyLoginRoutes, createPasskeyRoutes } from '../presentation/routes/passkeyRoutes';
import { createSsoAdminRoutes, createSsoLoginRoutes } from '../presentation/routes/ssoRoutes';
import { createAgentHostRoutes } from '../presentation/routes/agentHostRoutes';
import { AGENT_HOST_BASE_PATH, LEGACY_AGENT_HOST_PATHS, mountWithLegacyAliases } from '../presentation/middleware/legacyAlias';
import { createSkillAssignmentRoutes } from '../presentation/routes/skillAssignmentRoutes';
import { createArtifactAssignmentRoutes } from '../presentation/routes/artifactAssignmentRoutes';
import { createMarketplaceStatsRoutes } from '../presentation/routes/marketplaceStatsRoutes';
import { createPersonaRoutes } from '../presentation/routes/personaRoutes';
import { createPersonalityRoutes } from '../presentation/routes/personalityRoutes';
import { createChatRoutes } from '../presentation/routes/chatRoutes';

export function mountWebhookAndAuthRoutes(
  { app, db, tenantService, paymentProvider, runtimeService, authService, agentHostService }: RouteMountContext,
): void {
  // Payment webhooks — raw body required, no JWT, mounted before any body parsers
  app.route('/api/webhooks', createWebhookRoutes(tenantService, paymentProvider));

  // GitHub webhook — raw body required for HMAC verification, no JWT
  app.route('/api/webhooks', createGitHubWebhookRoutes(db, runtimeService));
  // The GitHub Actions execution surface: the runner script it downloads, and the
  // OIDC-authenticated op callback it drives the agent loop through. Deliberately
  // NOT under authMiddleware — an Actions runner has no tenant JWT; it proves
  // identity with a short-lived GitHub OIDC token instead (see the route file).
  app.route('/api/runtime/github-actions', createGitHubActionsRoutes(db));
  // CSP violation reports from the preview origin's scripts (W10 control 6). No JWT:
  // browsers send reports without credentials. Rate-limited per IP; telemetry only.
  app.route('/api/runtime/csp-report', createCspReportRoutes());
  // Signed per-app worker egress policy (W10 control 6). Its own authMiddleware; ahead of `/api/runtime`.
  app.route('/api/runtime/resource-leases', createPreviewResourceRoutes(db));
  app.route('/api/runtime/worker-policy', createWorkerPolicyRoutes(db));

  // GitHub Actions deploy ingress — no JWT: a CI runner has no tenant token.
  // Authenticated by a GitHub OIDC token (which repo is calling) and authorized
  // by the repo↔project binding. See deployRoutes.ts.
  app.route('/api/deploy', createDeployRoutes());

  // GitLab + Bitbucket webhooks — ingest commits/MRs/PRs/issues into activity_events
  // (token / HMAC verified), the live twins of the cron poller, AND feed pipeline /
  // build-status results into the same CI → auto-fix loop as GitHub.
  app.route('/api/webhooks', createGitLabWebhookRoutes(db, runtimeService));
  app.route('/api/webhooks', createBitbucketWebhookRoutes(db, runtimeService));

  // Public workflow trigger entrypoints (webhook) — addressed by per-trigger
  // token, optional HMAC; no JWT. Mounted with the other public webhook routes.
  app.route('/api/workflow-triggers', createWorkflowTriggerRoutes(db));

  // Public Quality error ingest — keyed (bfq_ ingest key) or HMAC-signed webhooks;
  // no JWT. Tenant/project are resolved from the credential, never the request.
  app.route('/api/quality-ingest', createQualityIngestRoutes(db));

  // Public Product Feedback ingest — keyed (bff_ ingest key); no JWT. The
  // embeddable feedback snippet posts here from any application that carries it.
  app.route('/api/feedback-ingest', createFeedbackIngestRoutes(db));

  // Public Product Feedback provider webhooks — Sentry / PostHog deliver here.
  // No JWT and no ingest key: authorization is the provider's HMAC signature over
  // the raw body, verified against the tenant's stored secret. Same ingest path,
  // meter and human gate as the snippet above — only the door differs. Mounted
  // BENEATH /api/feedback-ingest (mirroring /api/quality-ingest/webhooks) so it
  // inherits the public-ingest CORS exemption rather than needing a second prefix
  // added to a list somebody would have to remember.
  app.route('/api/feedback-ingest/webhooks', createFeedbackWebhookRoutes(db));

  // Anonymous landing-prompt handoff: POST / is public (pre-auth); /claim applies
  // web-auth per-route so it can associate the row to the now-known user.
  app.route('/api/pending-prompts', createPendingPromptRoutes(db));

  // Public endpoints (no JWT required)
  app.route('/api/auth',    createAuthRoutes(authService, tenantService, db));
  // Not authentication, but kept at the `/api/auth` URLs the marketing and legal
  // pages already call: the newsletter door and the privacy/DSR channel.
  app.route('/api/auth',    createNewsletterRoutes(db));
  app.route('/api/auth',    createPrivacyRoutes(db));
  app.route('/api/auth',    createOAuthRoutes(db));
  // Passkeys. Two routers because the halves have opposite auth requirements:
  // enrolment is web-JWT gated (you add a key to an account you are already in),
  // sign-in cannot be, because signing in is what it does.
  app.route('/api/auth/passkeys', createPasskeyRoutes(db));
  app.route('/api/auth/passkey',  createPasskeyLoginRoutes(db));
  // Institutional single sign-on. The login half is unauthenticated by
  // construction — that is what signing in means — and the admin half is
  // manager-gated on its own path. See `ssoRoutes.ts` for the SAML decision.
  app.route('/api/auth/sso', createSsoLoginRoutes(db));
  app.route('/api/sso-connections', createSsoAdminRoutes(db));

  // BuilderForce Agents instances + skill assignments (tenant JWT inside each router)
  // Pre-rebrand aliases serve the SAME router and stamp `Deprecation` + successor
  // `Link`, so they can be retired on evidence. See {@link mountWithLegacyAliases}.
  mountWithLegacyAliases(app, AGENT_HOST_BASE_PATH, LEGACY_AGENT_HOST_PATHS, () => createAgentHostRoutes(db, agentHostService));
  app.route('/api/skill-assignments', createSkillAssignmentRoutes(db));
  app.route('/api/artifact-assignments', createArtifactAssignmentRoutes(db));
  app.route('/api/marketplace-stats', createMarketplaceStatsRoutes(db));
  app.route('/api/personas', createPersonaRoutes(db));
  // Personality LEARNING + TRACKING (Gaps 6 & 7) — usage events + outcome-driven
  // trait reinforcement (propose/apply/dismiss). Reinforcement reads real run
  // outcomes (run_model_outcomes) so a suggestion is LIVE from real data.
  app.route('/api/personality', createPersonalityRoutes(db));

  // Chat persistence (agentHost-auth writes + tenant-JWT reads)
  app.route('/api', createChatRoutes(db));
}

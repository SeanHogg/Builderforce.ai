/**
 * Route group: the kernel's object/domain surface, the hiring and gig marketplaces, diagnostics
 * tools, and the unauthenticated public reads (sites, campaign tracking, booking, developer API).
 */
import type { RouteMountContext } from './appServices';
import { createObjectRoutes } from '../presentation/routes/objectRoutes';
import { createObjectRegistry } from '../application/kernel/ObjectRegistry';
import { resolveSessionGrant } from '../application/creation/sessionAccess';
import { createTimecardRoutes } from '../presentation/routes/activityRoutes';
import { createJobRoutes, createNotificationRoutes } from '../presentation/routes/jobRoutes';
import { createHiringRoutes } from '../presentation/routes/hiringRoutes';
import { createAtsRoutes } from '../presentation/routes/atsRoutes';
import { createEmailPreferenceRoutes } from '../presentation/routes/emailPreferenceRoutes';
import { createAccountBrainPreferenceRoutes } from '../presentation/routes/accountBrainPreferenceRoutes';
import { createReleaseNoteRoutes } from '../presentation/routes/releaseNoteRoutes';
import { createAiBriefRoutes } from '../presentation/routes/aiBriefRoutes';
import { lazyBriefTriggerFor } from '../buildDailyBrief';
import { createGigMarketplaceRoutes, createEngagementBoardRoutes, createDeliverableRoutes } from '../presentation/routes/gigMarketplaceRoutes';
import { createFreelancerMessagingRoutes } from '../presentation/routes/freelancerMessagingRoutes';
import { createLimbicRoutes } from '../presentation/routes/limbicRoutes';
import { createToolRoutes } from '../presentation/routes/toolRoutes';
import { createSalaryRoutes } from '../presentation/routes/salaryRoutes';
import { createReferenceRoutes } from '../presentation/routes/referenceRoutes';
import { createCareerAiRoutes } from '../presentation/routes/careerAiRoutes';
import { createRfpRoutes } from '../presentation/routes/rfpRoutes';
import { createMarketingRoutes } from '../presentation/routes/marketingRoutes';
import { createDemoRoutes } from '../presentation/routes/demoRoutes';
import { createVisitorRoutes } from '../presentation/routes/visitorRoutes';
import { createBrainFilesRoutes } from '../presentation/routes/brainFilesRoutes';
import { createMonitorWebhookRoutes } from '../presentation/routes/monitorWebhookRoutes';
import { createHooksRoutes } from '../presentation/routes/hooksRoutes';
import { createSitesRoutes } from '../presentation/routes/sitesRoutes';
import { createCampaignTrackRoutes, createMarketingAssetRoutes } from '../presentation/routes/campaignRoutes';
import { createCandidateBookingRoutes } from '../presentation/routes/candidateBookingRoutes';
import { createPublicApiRoutes } from '../presentation/routes/publicApiRoutes';

export function mountKernelAndPublicRoutes(
  { app, db, env, toolService, auditRunner, taskService, runtimeService, marketingService }: RouteMountContext,
): void {
  // ── The kernel, exposed ONCE (PRD 20 §6.3) ────────────────────────────────
  //
  // `/api/objects/:id` and its five relations replace the six-to-forty
  // per-subsystem copies of each: one timeline endpoint, one comment thread, one
  // member list, one share sheet with one revocation path, one revision history.
  // `/api/<domain>` is the roster as a route surface — fifteen groups, one per
  // seat, each answering the same four questions so a surface can be built once.
  //
  // Both take an application-layer PORT rather than a database: `src/index.ts` is
  // outside the presentation layer, so this is where the connection is bound to
  // the use cases and the route files stay free of `src/infrastructure`.
  //
  // A board's members and shares are its ACCESS (migration 1264): the registry refuses
  // generic writes to them, and admits a generic read only through the board's own
  // grant — injected here so the kernel never imports the canvas domain.
  app.route('/api/objects', createObjectRoutes(createObjectRegistry(db, env, {
    creation_session: async ({ tenantId, refId, userId }) =>
      (await resolveSessionGrant(db, refId, tenantId, userId, env)) !== null,
  })));
  app.route('/api/timecards', createTimecardRoutes());
  // Two-sided marketplace: job postings + proposals (bidding) and the in-app feed.
  app.route('/api/jobs', createJobRoutes());
  // The Recruiter seat: funnel conversion, candidate self-schedule links, lawful basis
  // and retention, and aggregate diversity reporting.
  app.route('/api/hiring', createHiringRoutes(db));
  // The ATS itself: applications, the stage board, interview kits, decisions and offers.
  // Separate from /api/hiring because that is the Recruiter's REPORTING and compliance
  // surface (funnel, consent, erasure, diversity, booking links) while this is the one
  // they WORK — different gate, different readers.
  app.route('/api/ats', createAtsRoutes(db));
  app.route('/api/notifications', createNotificationRoutes());

  // Email language + consent. The /unsubscribe leg is intentionally PUBLIC (no
  // session) — it is the CAN-SPAM opt-out link carried in every lifecycle mail.
  app.route('/api/email-preferences', createEmailPreferenceRoutes(db));
  app.route('/api/account/brain-preferences', createAccountBrainPreferenceRoutes(db));
  // Platform release notes — public published changelog (footer "What's new"
  // panel) + superadmin authoring + manual weekly-digest trigger.
  app.route('/api/release-notes', createReleaseNoteRoutes(db));
  // Daily AI Brief — PUBLIC reads (latest issue, archive, research library); reads advance it lazily (lazyBriefTrigger), no cron.
  app.route('/api/ai-brief', createAiBriefRoutes(db, lazyBriefTriggerFor(db)));
  // Gig Marketplace (0293): publish a ticket as a gig, a hired freelancer's scoped
  // board access, and deliverable proposals the employer AI-evaluates.
  app.route('/api/marketplace', createGigMarketplaceRoutes());
  app.route('/api/engagement-board', createEngagementBoardRoutes(db));
  app.route('/api/deliverables', createDeliverableRoutes(db));
  // In-platform messaging (0298): employer<->freelancer threads scoped to an
  // engagement / job / proposal, with attachments + notification-fed unread counts.
  app.route('/api/conversations', createFreelancerMessagingRoutes());

  // Limbic affective layer — serves the shared compiler's directive block to
  // clients that can't bundle it (the VS Code built-in agent).
  app.route('/api/limbic', createLimbicRoutes(db));

  // Diagnostics & Tools — list/get/compute are public (free preview);
  // save/runs apply auth + manager role inside the router.
  app.route('/api/tools', createToolRoutes(toolService, auditRunner, db, runtimeService));
  // The public salary guide — bounded catalog, fully cached, no tenant data.
  app.route('/api/salary', createSalaryRoutes());
  // Professional references — private per person; only /shared/:token is public.
  app.route('/api/references', createReferenceRoutes(db));
  // Model-assisted résumé work — the generative half of the career domain (XYZ rewrite,
  // bullet merge, graded read) plus the threaded review queue. Every capability is
  // grounded on the deterministic reading in `application/career`, never a replacement.
  app.route('/api/career-ai', createCareerAiRoutes(db));
  // RFP / RFQ Response — pre-sales proposal generation (PRD 15). Reuses the diagnostics
  // scan (freshness gate) + audit runner (re-scan) grounded in the same toolService.
  app.route('/api/rfp', createRfpRoutes(db, toolService, auditRunner, taskService));
  app.route('/api/marketing', createMarketingRoutes(marketingService));
  // Sales-cycle demo accounts — public one-click persona demo sessions, funnel
  // telemetry, book-a-demo leads, and the (guarded) deploy-hook reseed.
  app.route('/api/demo', createDemoRoutes());
  app.route('/api/visitor', createVisitorRoutes(db));

  // Signed vision attachments — public, but each object is gated by a short-lived
  // HMAC (?exp&sig minted at /api/brain/uploads/sign). Lets an upstream LLM
  // provider fetch an oversize image without the tenant JWT. No JWT here.
  app.route('/api/brain-files', createBrainFilesRoutes());

  // Monitor-signal webhooks — public, gated per-monitor by a secret token; the
  // tenant is resolved from the monitor row. External monitoring tools POST breach/
  // heartbeat signals here. No tenant JWT.
  app.route('/api/monitor-webhooks', createMonitorWebhookRoutes(db));

  // Published IDE (Designer) sites — public static hosting from R2. Served at
  // <sub>.builderforce.ai via the wildcard route; the path form
  // /api/sites/<sub>/... is the always-on fallback. No JWT (these are public websites).
  // Project backend ingress — where a provider's webhook lands (an inbound SMS,
  // an IVR leg on a live call, a delivery-status callback). Public by necessity:
  // Twilio cannot present a session. Authentication is per MESSAGE — each handler
  // declares how its caller is proved and an unverified request never runs a step.
  // The token in the path only prevents enumeration. See hooksRoutes.ts.
  app.route('/hooks', createHooksRoutes(db));

  app.route('/api/sites', createSitesRoutes());

  // Campaign open / click / unsubscribe. Hit by a recipient's MAIL CLIENT, so it
  // is mounted here with the other unauthenticated public surfaces — the only
  // credential is the unguessable per-recipient token in the path.
  app.route('/api/campaign-track', createCampaignTrackRoutes(db));

  // Campaign logos and images. Also hit by a recipient's mail client — an image
  // behind authMiddleware renders as a broken box in every inbox — so it is
  // public and addressed only by the asset's unguessable token.
  app.route('/api/campaign-assets', createMarketingAssetRoutes(db));

  // Candidate self-scheduling. Opened by a CANDIDATE, who has no account and should not
  // be asked to make one to pick an interview time — the requirement that kept interview
  // scheduling a manual email thread while a correct availability solver sat unused with
  // one internal consumer. The only credential is the unguessable token in the path, and
  // it resolves to exactly one interview's offered slots.
  app.route('/api/booking', createCandidateBookingRoutes(db));

  // Public Developer API (Bearer <developer_api_key> for read-only; tenant JWT for key management)
  app.route('/api/v1', createPublicApiRoutes(db));
}

/**
 * Superadmin marketing / growth routes — /api/admin/*
 *
 * guest-sessions, creation-sessions, outcome-metrics, visitor-flow, sales-leads,
 * broadcasts, suspect accounts and the cross-tenant feedback roll-up.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { positiveIntParam } from '../../domain/shared/boundedInt';
import { requestDb } from '../../application/shared/dbHandle';
import { listCreationSessions } from '../../application/admin/adminCreationSessions';
import { SALES_LEAD_STATUSES, listSalesLeads, updateSalesLeadStatus } from '../../application/admin/adminLeads';
import { listSuspectAccounts, revokeSuspectVerification, suspectRevokeIds } from '../../application/admin/adminSuspectAccounts';
import { cachedOutcomeValueRollup } from '../../application/admin/adminOutcomeMetrics';
import { GuestPromptService } from '../../application/marketing/GuestPromptService';
import { VisitorJourneyService, VISITOR_FLOW_WINDOWS } from '../../application/marketing/VisitorJourneyService';
import {
  broadcastVocabulary,
  PlatformBroadcastService,
} from '../../application/marketing/PlatformBroadcastService';
import { isValidVisitorId } from '../../application/marketing/MarketingService';
import { reviewFeedbackSubmission } from '../../application/feedback/feedbackEngine';
import { loadFeedbackQueue } from '../../application/feedback/feedbackQueries';
import { adminActorId, auditAdminNoIp } from './adminRouteAudit';
import { BroadcastBody, FeedbackReviewBody, SalesLeadPatchBody, SuspectRevokeBody } from './adminRoutes.schemas';
import { FEEDBACK_DECISION_ERROR, feedbackQueueFilter, isFeedbackDecision } from './feedbackHttp';
import { daysParam } from './queryParams';
import { parseOptionalBody } from './requestBody';

export function createAdminMarketingRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // Suspect accounts — a review surface, not an automatic purge.
  //
  // Migration 0285 introduced the signup OTP gate and backfilled
  // `email_verified_at = created_at` for EVERY account that already existed —
  // necessary (nobody could be locked out retroactively) and, for the fake
  // accounts created before the gate, a free pass. The backfill left a
  // signature: `email_verified_at = created_at` to the second is not something
  // a real verification produces. Combined with "never signed in" and a
  // disposable mail domain, that is enough to review by hand.
  router.get('/accounts/suspect', async (c) => {
    return c.json({ accounts: await listSuspectAccounts(requestDb(c)) });
  });

  router.post('/accounts/suspect/revoke', async (c) => {
    const body = await parseOptionalBody(c, SuspectRevokeBody);
    const userIds = suspectRevokeIds(body.userIds);
    if (userIds.length === 0) return c.json({ error: 'userIds is required' }, 400);
    // Clearing the stamp, not deleting the account: the person gets the ordinary
    // "verify your email" path on next sign-in, and a real account that was
    // caught by the heuristic recovers itself without an admin doing anything.
    // Superadmins are excluded in SQL as well as in the read — a wrong id here
    // must not be able to lock the operator out.
    return c.json({ revoked: await revokeSuspectVerification(requestDb(c), userIds) });
  });

  // An anonymous visitor who types a prompt IS a lead, and this is the only place
  // the funnel is visible end to end. Served by the application service so the
  // aggregate, its cache and its invalidation live in ONE place (the console and
  // the broadcast targeting read the same numbers, and they must agree).
  router.get('/guest-sessions', async (c) => {
    const service = new GuestPromptService(requestDb(c));
    return c.json(await service.listSessionsWithIntent(c.env));
  });

  router.get('/guest-sessions/:visitorId', async (c) => {
    const visitorId = c.req.param('visitorId');
    if (!isValidVisitorId(visitorId)) return c.json({ error: 'Invalid visitor id' }, 400);
    const service = new GuestPromptService(requestDb(c));
    return c.json({ prompts: await service.listPromptsForVisitor(visitorId) });
  });

  // Erase what a visitor typed. A prompt is free text a person wrote, so it is
  // personal data — and it is keyed by an opaque visitor id rather than a user
  // row, so no account deletion or foreign-key cascade would ever reach it. This
  // is how a privacy request that names a visitor gets ACTIONED instead of only
  // tracked in `privacy_requests`. Audited, because erasing evidence without a
  // record of who erased it is the wrong kind of clean.
  router.delete('/guest-sessions/:visitorId/prompts', async (c) => {
    const visitorId = c.req.param('visitorId');
    if (!isValidVisitorId(visitorId)) return c.json({ error: 'Invalid visitor id' }, 400);
    const db = requestDb(c);
    const actorId = adminActorId(c);
    const erased = await new GuestPromptService(db).forgetVisitor(c.env, visitorId, actorId);
    await auditAdminNoIp(c, 'GUEST_PROMPTS_ERASED', {
      metadata: { visitorId, ...erased },
    });
    // `erased` is the headline number the drawer reports: the total across EVERY
    // registered eraser (prompts, journey, Insights recordings), not prompts alone.
    return c.json(erased);
  });

  // Cross-tenant operational view of durable Canvases. Invitations are nested
  // with their Session so support/growth can trace the invited address through
  // pending, accepted, expired, and revoked states without treating an invite as
  // newsletter consent.
  router.get('/creation-sessions', async (c) => {
    return c.json({ sessions: await listCreationSessions(requestDb(c)) });
  });

  // Content-free value generation across the platform, optionally narrowed to
  // one tenant or project. The previous equal-length period is the baseline.
  router.get('/outcome-metrics', async (c) => {
    const days = daysParam(c.req.query('days'), 30, 365, 7);
    const tenantId = positiveIntParam(c.req.query('tenantId'));
    const projectId = positiveIntParam(c.req.query('projectId'));
    return c.json(await cachedOutcomeValueRollup(c.env, requestDb(c), { days, tenantId, projectId }));
  });

  // The anonymous funnel AS A GRAPH (replaces `GET /demo/funnel`, a persona x
  // stage COUNT matrix): a leak lives on an edge, which a count matrix cannot
  // show. Persona is still on every row. Served by the application service so
  // the scan bounds, the cache and the aggregation live in one place.
  router.get('/visitor-flow', async (c) => {
    const service = new VisitorJourneyService(requestDb(c), c.env);
    const days = Number(c.req.query('days') ?? VISITOR_FLOW_WINDOWS.defaultDays);
    return c.json(await service.flowGraph(days));
  });

  router.get('/visitor-flow/:visitorId', async (c) => {
    const visitorId = c.req.param('visitorId');
    if (!isValidVisitorId(visitorId)) return c.json({ error: 'Invalid visitor id' }, 400);
    const service = new VisitorJourneyService(requestDb(c), c.env);
    return c.json(await service.journeyFor(visitorId));
  });

  // Book-a-demo pipeline: list newest-first, update status as sales works them.
  router.get('/sales-leads', async (c) => {
    const status = (c.req.query('status') ?? '').trim();
    return c.json({ leads: await listSalesLeads(requestDb(c), status) });
  });

  router.patch('/sales-leads/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseOptionalBody(c, SalesLeadPatchBody);
    if (!body.status || !(SALES_LEAD_STATUSES as readonly string[]).includes(body.status)) {
      return c.json({ error: `status must be one of ${SALES_LEAD_STATUSES.join(', ')}` }, 400);
    }
    const lead = await updateSalesLeadStatus(requestDb(c), id, body.status);
    if (!lead) return c.json({ error: 'Lead not found' }, 404);
    return c.json({ lead });
  });

  // Platform broadcasts — the channel to visitors who have no workspace to reach
  // them through (no email, no account, but an open tab). Every write publishes:
  // caches dropped and one `{type:'changed'}` frame to the shared relay room, so
  // a banner appears in open tabs rather than on next load.
  router.get('/broadcasts', async (c) => {
    const service = new PlatformBroadcastService(requestDb(c));
    return c.json({
      broadcasts: await service.listForConsole(c.env),
      vocabulary: broadcastVocabulary,
    });
  });

  router.post('/broadcasts', async (c) => {
    const body = await parseOptionalBody(c, BroadcastBody);
    const db = requestDb(c);
    const actorId = adminActorId(c);
    const created = await new PlatformBroadcastService(db).create(c.env, body, actorId);
    if (!created) return c.json({ error: 'A broadcast needs a message.' }, 400);
    await auditAdminNoIp(c, 'PLATFORM_BROADCAST_CREATED', {
      metadata: { broadcastId: created.id, status: created.status, audience: created.audience },
    });
    return c.json({ broadcast: created }, 201);
  });

  router.patch('/broadcasts/:id', async (c) => {
    const id = positiveIntParam(c.req.param('id'));
    if (id === undefined) return c.json({ error: 'Invalid broadcast id' }, 400);
    const body = await parseOptionalBody(c, BroadcastBody);
    const db = requestDb(c);
    if (!await new PlatformBroadcastService(db).update(c.env, id, body)) {
      return c.json({ error: 'Broadcast not found' }, 404);
    }
    await auditAdminNoIp(c, 'PLATFORM_BROADCAST_UPDATED', {
      metadata: { broadcastId: id, patch: body },
    });
    return c.json({ ok: true });
  });

  // Engagement survives in activity_log.
  router.delete('/broadcasts/:id', async (c) => {
    const id = positiveIntParam(c.req.param('id'));
    if (id === undefined) return c.json({ error: 'Invalid broadcast id' }, 400);
    const db = requestDb(c);
    if (!await new PlatformBroadcastService(db).remove(c.env, id)) {
      return c.json({ error: 'Broadcast not found' }, 404);
    }
    await auditAdminNoIp(c, 'PLATFORM_BROADCAST_DELETED', {
      metadata: { broadcastId: id },
    });
    return c.body(null, 204);
  });

  /**
   * Cross-tenant product feedback roll-up — the dogfooding inbox. Shares the
   * ONE queue read the per-tenant triage queue uses (`loadFeedbackQueue`);
   * passing `tenantId: null` is what widens it to every workspace.
   */
  router.get('/feedback', async (c) => {
    const tenantParam = c.req.query('tenantId');
    const tenantId = tenantParam ? Number(tenantParam) : null;
    if (tenantId != null && !Number.isFinite(tenantId)) return c.json({ error: 'Invalid tenantId' }, 400);
    return c.json(await loadFeedbackQueue(requestDb(c), c.env, feedbackQueueFilter(c, { tenantId })));
  });

  /**
   * Superadmin review of any tenant's request. The decision runs through the
   * SAME engine as tenant-side triage, so approving here un-gates the ticket
   * identically — there is no second, privileged approval path to keep in sync.
   */
  router.post('/feedback/:id/review', async (c) => {
    const body = await parseOptionalBody(c, FeedbackReviewBody);
    if (!isFeedbackDecision(body.decision)) return c.json({ error: FEEDBACK_DECISION_ERROR }, 400);
    if (typeof body.tenantId !== 'number') return c.json({ error: 'tenantId is required' }, 400);

    const result = await reviewFeedbackSubmission(requestDb(c), c.env, {
      tenantId: body.tenantId,
      submissionId: c.req.param('id'),
      decision: body.decision,
      reviewerUserId: (c.get('userId') as string | undefined) ?? null,
    });
    if (!result.ok) return c.json({ error: 'Submission not found' }, 404);
    return c.json({ ok: true, taskId: result.taskId });
  });

  return router;
}

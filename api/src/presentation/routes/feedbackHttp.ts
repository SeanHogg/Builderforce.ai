/**
 * The HTTP shape of a feedback submit outcome — written once, used by all three
 * inbound doors (the public snippet, the in-app panel and the provider webhooks).
 *
 * Every door calls the SAME engine and therefore gets the same three outcomes back:
 * accepted, refused by the collector's rolling-24h abuse ceiling, or refused by the
 * tenant's monthly plan quota. Mapping those to a status code is presentation work,
 * so it lives here rather than in the engine — but it lives in ONE place rather
 * than in each router, because three hand-written copies is how a caller ends up
 * seeing `429 rate limited` on one channel and `202 accepted` on another for the
 * identical refusal, and a client cannot then tell "come back tomorrow" from
 * "upgrade the plan".
 *
 * The collector's ceiling is abuse protection — a true rate limit — so it stays 429.
 * The monthly quota is a PLAN limit (an upgrade raises it), so it is the shared 402
 * `PlanLimitRefusal` (`feedback_submissions_cap_reached`, §7.1), as the error-ingest gate
 * answers (`qualityIngestRefusal`). The body keeps `quotaExceeded` plus the
 * `effectivePlan / used / limit` triple for callers that already read them.
 */

import type { Context } from 'hono';
import { buildPlanLimitRefusal } from '@builderforce/spend-contract';
import type { HonoEnv } from '../../env';
import type { SubmitQuotaExceeded, SubmitResult } from '../../application/feedback/feedbackEngine';
import { parseFeedbackStatus, type FeedbackListFilter } from '../../application/feedback/feedbackQueries';
import { limitParam } from './queryParams';

export type FeedbackSubmitOutcome = SubmitResult | { rateLimited: true } | SubmitQuotaExceeded;

/** The monthly quota's 402, written once for every feedback door (snippet, panel, provider webhook). */
export function feedbackQuotaRefusal(c: Context<HonoEnv>, quota: Omit<SubmitQuotaExceeded, 'quotaExceeded'>): Response {
  const { refusal, effectivePlan, used, limit } = quota;
  return c.json({ quotaExceeded: true, effectivePlan, used, limit, ...buildPlanLimitRefusal(refusal) }, 402);
}

/**
 * Render a submit outcome as the response. `acceptedStatus` differs by door only
 * because it always has: the public snippet answers 202 (queued for a human), the
 * authenticated panel answers 201 (a resource the caller can now see in triage).
 */
export function respondToFeedbackSubmit(
  c: Context<HonoEnv>,
  result: FeedbackSubmitOutcome,
  acceptedStatus: 201 | 202 = 202,
): Response {
  if ('quotaExceeded' in result) return feedbackQuotaRefusal(c, result);
  if ('rateLimited' in result && result.rateLimited) {
    return c.json({ error: 'Daily feedback limit reached for this collector', rateLimited: true }, 429);
  }
  return c.json(result, acceptedStatus);
}

/**
 * The triage-queue query string (`status`, `limit`, `before`) read ONCE for both
 * queue doors — the workspace queue and the superadmin roll-up — so a paging or
 * status-filter rule cannot differ between them. The caller supplies the scope.
 */
export function feedbackQueueFilter(
  c: Context<HonoEnv>,
  scope: { tenantId: number | null; projectId?: number | null },
): FeedbackListFilter {
  return {
    tenantId: scope.tenantId,
    projectId: scope.projectId ?? null,
    status: parseFeedbackStatus(c.req.query('status')),
    limit: c.req.query('limit') ? limitParam(c.req.query('limit'), 50, 500) : undefined,
    before: c.req.query('before') ?? null,
  };
}

/** The human gate's two answers; anything else is the caller's 400. */
export function isFeedbackDecision(value: unknown): value is 'approved' | 'declined' {
  return value === 'approved' || value === 'declined';
}

export const FEEDBACK_DECISION_ERROR = "decision must be 'approved' or 'declined'";

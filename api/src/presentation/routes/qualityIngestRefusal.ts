/**
 * The error-event cap's answer, ONCE for every Quality ingest door (keyed SDK ingest, OTLP,
 * provider webhooks, the client-report and product-report doors, and the collector test event).
 *
 * A capped batch is a plan limit, not a rate limit (§7.1): HTTP 402 with the shared
 * `PlanLimitRefusal` body (`error_events_cap_reached`), so the web app opens its wall and an SDK
 * treats it as a quota stop instead of backing off and retrying. The ingest counts ride along so a
 * caller that logged them still can.
 */
import type { Context } from 'hono';
import { buildPlanLimitRefusal } from '@builderforce/spend-contract';
import type { IngestResult } from '../../application/quality/ingestEngine';

/** The 402 for a batch the monthly cap refused, or null when the cap did not refuse it. */
export function errorEventsCapRefusal(c: Context, result: IngestResult): Response | null {
  if (!result.capExceeded || !result.refusal) return null;
  const { refusal, ...counts } = result;
  return c.json({ ...counts, ...buildPlanLimitRefusal(refusal) }, 402);
}

/** The ingest door's answer: the cap's 402, else 202 with the counts. */
export function ingestAnswer(c: Context, result: IngestResult): Response {
  return errorEventsCapRefusal(c, result) ?? c.json(result, 202);
}

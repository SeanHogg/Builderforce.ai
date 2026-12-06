/**
 * THE responder for a plan-limit refusal: HTTP 402 with the shared `PlanLimitRefusal`
 * body (`@builderforce/spend-contract`). Every plan allowance and wallet gate answers
 * through it — the token, credit, media, spend and plan-resource caps — so the client
 * has ONE refusal shape to recognise and ONE wall to open.
 *
 * 429 is reserved for true rate limiting (`rateLimitResponse.ts`); a plan allowance is
 * never a rate limit, which is exactly why the client never showed the old 429s as a wall.
 */
import type { Context } from 'hono';
import { buildPlanLimitRefusal, type PlanLimitRefusal, type PlanLimitRefusalInput } from '@builderforce/spend-contract';

/** The refusal as a `Response`, for a gate that returns one (the gateway pipeline). */
export function planLimitRefusalResponse(refusal: PlanLimitRefusalInput | PlanLimitRefusal): Response {
  const body: PlanLimitRefusal = 'error' in refusal ? refusal : buildPlanLimitRefusal(refusal);
  return new Response(JSON.stringify(body), {
    status: 402,
    headers: { 'content-type': 'application/json' },
  });
}

/** The refusal through a Hono context — `return planLimitRefusal(c, refusal)`. */
export function planLimitRefusal(c: Context, refusal: PlanLimitRefusalInput | PlanLimitRefusal): Response {
  const body: PlanLimitRefusal = 'error' in refusal ? refusal : buildPlanLimitRefusal(refusal);
  return c.json(body, 402);
}

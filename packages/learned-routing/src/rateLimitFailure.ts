/**
 * ONE reading of "the provider throttled this run", shared by every place that has to tell an
 * AVAILABILITY failure (a model or pool at capacity: demote the model, do not call it bad) from a
 * quality one - the cloud's failure classifier and the ONE agent's outcome row. Two copies drifted
 * once (on-prem read "HTTP 529 over capacity" as a quality failure; the cloud read it as availability).
 *
 * Lives here because this package owns the run-outcome contract and the availability signal it feeds
 * (`rateLimited`), and is dependency-free and I/O-free: compiled into the Worker, the browser and Node.
 */

/**
 * The words a provider or gateway uses when it is throttling, overloaded or out of capacity: 429/529,
 * Anthropic's `overloaded_error`, Google's `RESOURCE_EXHAUSTED`, and the failover chain's own
 * "in cooldown / all in cooldown or unavailable" wording for a provider it has already seen throttle.
 */
const AVAILABILITY =
  /\b429\b|\b529\b|rate.?limit|too many requests|over ?capacity|capacity limit|overloaded|resource has been exhausted|\bin cooldown\b|cooldown or unavailable/i;

/**
 * Google's gRPC status code, matched CASE-SENSITIVELY and anchored: a sandbox's "Resource exhausted: disk
 * full" is not a throttle, only the provider's `RESOURCE_EXHAUSTED` status is.
 */
const GRPC_RESOURCE_EXHAUSTED = /\bRESOURCE_EXHAUSTED\b/;

/** HTTP statuses that mean "throttled / overloaded" on their own, whatever the body says. */
const AVAILABILITY_STATUSES: ReadonlySet<number> = new Set([429, 529]);

/**
 * The codes OUR gateway answers 402 with when a TENANT spends its own allowance or wallet (the
 * `PLAN_LIMIT_CODES` of `@builderforce/spend-contract`; the SDK's `TOKEN_CAP_CODES` is the same list, and
 * `tenantBudgetCodesParity.test.ts` fails if any of the three drift). The customer used what they were
 * given: no model is throttled, so none of these is an availability signal and none may demote anything.
 * An EXPLICIT list, not a `*_limit_exceeded` pattern: OpenAI's own `rate_limit_exceeded` is a genuine
 * provider throttle and must keep reading as one.
 */
export const TENANT_BUDGET_CODES: readonly string[] = [
  'ai_credits_exhausted',
  'container_minutes_exhausted',
  'storage_cap_reached',
  'byo_fee_unfunded',
  'api_balance_exhausted',
  'api_key_budget_exceeded',
  'plan_feature_unavailable',
  'auto_window_exhausted',
  'daily_token_limit_reached',
  'seat_spend_cap_reached',
  'error_events_cap_reached',
  'realtime_editor_limit_reached',
  'outbound_fetches_cap_reached',
  'feedback_submissions_cap_reached',
];

const BUDGET_CODE = new RegExp(`\\b(?:${TENANT_BUDGET_CODES.join('|')})\\b`);

/**
 * The gateway's human wording for the same thing, for a message that arrives without its code. TENANT
 * phrasing only: "Plan daily token limit reached (50,000 tokens)", "...allowance reached", "Daily image
 * generation limit reached", "Monthly AI spend cap reached", "Daily premium-model budget exhausted". NOT a run
 * stopping at its OWN per-run cap ("token limit reached (12/200000 tokens)" - no plan or window word), and NOT
 * a bare "budget exhausted" ("401 Unauthorized ... retry budget exhausted").
 */
const BUDGET_WORDING = new RegExp(
  [
    /(?:plan|daily|monthly|agenthost)\b[^.]{0,30}\btoken limit reached/,
    /generation limit reached/,
    /allowance reached/,
    /spend cap reached/,
    /premium-model budget exhausted/,
  ]
    .map((re) => re.source)
    .join('|'),
  'i',
);

/** True when `message` says a TENANT spent its own cap or allowance (not that any model was throttled). */
export function isTenantBudgetFailure(message: string | null | undefined): boolean {
  return !!message && (BUDGET_CODE.test(message) || BUDGET_WORDING.test(message));
}

/**
 * True when `message` says a model or pool was throttled or at capacity (not that a tenant spent a cap).
 * `status` is the HTTP status a caller already holds (the legacy runner's FailoverError carries one): a 429/529
 * counts even when the message body does not say so. A tenant budget answer wins first either way.
 */
export function isRateLimitFailure(message: string | null | undefined, status?: number | null): boolean {
  if (isTenantBudgetFailure(message)) return false;
  return (status != null && AVAILABILITY_STATUSES.has(status)) || (!!message && (AVAILABILITY.test(message) || GRPC_RESOURCE_EXHAUSTED.test(message)));
}

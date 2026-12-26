/**
 * Failed-response BODY classifiers — "is this 4xx really a capacity limit / context
 * overflow / schema ceiling?" — and the one shared 4xx throw that applies them.
 */

import { VendorFatalError, VendorRetryableError, VendorSchemaError } from './errors';

/**
 * Stable marker embedded in the retryable error a capacity/billing limit raises
 * ({@link throwClassified4xx}). The cooldown store keys off this exact substring
 * to give a capacity failure a LONG vendor backoff (a usage cap won't recover in
 * the 5-minute transient window), so the gateway stops re-hammering — and
 * re-spending on — a metered key that has hit its monthly limit. Shared so the
 * producer (here) and the classifier (cooldownStore.classifyFailure) can't drift.
 */
export const CAPACITY_LIMIT_MARKER = 'capacity/usage limit';

/**
 * True when a non-OK 4xx body is a CAPACITY / BILLING / ACCOUNT condition — a
 * usage cap, spend limit, low credit balance, exhausted quota, unverified payment
 * method or a suspended/inactive account — rather than a malformed request.
 *
 * Several upstreams return these as HTTP **400** (not 429 or 402): Anthropic emits
 * `invalid_request_error` "You have reached your specified API usage limits" /
 * "Your credit balance is too low to access the Anthropic API", OpenAI-shaped
 * vendors use `insufficient_quota` / "exceeded your current quota", and Meta
 * answers "Billing verification failed. Please check your payment method."
 *
 * None are payload bugs — the *request* is fine and a DIFFERENT vendor can serve
 * it — so the cascade must fail over (and cool this vendor) instead of hard-failing
 * the run with a misleading 400.
 *
 * The account-unusable half is deliberately grouped with capacity rather than with
 * `auth`: a dead payment method does not recover inside the 5-minute transient
 * window any more than a monthly cap does, and the capacity class already carries
 * the right response — a 60-minute backoff that trips the VENDOR cooldown on the
 * first strike, because one unusable account is unusable for every model on it.
 */
export function isCapacityLimitBody(text: string | undefined | null): boolean {
  if (!text) return false;
  return (
    /usage\s+limit|weekly\b[^.]{0,40}\blimit|hit\s+(?:your|the)\b[^.]{0,40}\blimit|credit\s+balance|extra\s+usage\s+credits|out\s+of\s+credits?\b|insufficient[_\s-]?quota|exceeded\s+your\s+(current\s+)?quota|(?:usage\s+)?allowance\b[^.]{0,30}\b(depleted|exhausted|used)|spend(ing)?\s+limit|billing\s+(hard\s+)?limit|reached\s+your[^.]*\blimit/i.test(text)
    || isAccountUnusableBody(text)
  );
}

/**
 * True when a 4xx body says the ACCOUNT itself cannot serve requests — billing
 * unverified, no payment method, subscription inactive, account suspended or
 * deactivated. Split out from the usage-cap patterns above because the two read
 * differently even though they earn the identical response (fail over + long
 * vendor cooldown), and because a reader tracing "why did my BYO key stop being
 * used" needs to find this list by name.
 *
 * Deliberately requires an explicit billing/account signal: a bare "invalid
 * request" or a validation error naming a parameter must stay a request_error, or
 * a genuine payload bug would be silently retried across every vendor in the chain.
 */
export function isAccountUnusableBody(text: string | undefined | null): boolean {
  if (!text) return false;
  return /billing\s+(verification|is\s+not|not)\b|verify\s+your\s+billing|payment\s+(method|details|information)|payment\s+required|add\s+a\s+payment|no\s+active\s+subscription|subscription\s+(has\s+)?(expired|inactive|cancell?ed)|account\b[^.]{0,24}?\b(suspended|deactivated|disabled|not\s+active|inactive)|not\s+been\s+activated|access\s+(is\s+)?(suspended|revoked)/i.test(
    text,
  );
}

/** Some OpenRouter upstreams report context-window overflow as HTTP 400 instead
 * of 413. The payload is valid for the gateway; a larger-window model can serve
 * it, so normalize this narrow message class to the existing 413 cascade path. */
export function isContextOverflowBody(text: string | undefined | null): boolean {
  if (!text) return false;
  return /context\s*(window|length)|maximum\s+context|too\s+many\s+tokens|prompt\s+is\s+too\s+long|input.*token.*(?:exceed|limit)|estimated\s+tokens.*exceed/i.test(text);
}

/**
 * Stable `reason` slug a schema-shape rejection carries through the cascade
 * ({@link VendorSchemaError} → `DispatchAttempt.reason` → `FailoverEvent.reason`
 * → the terminal `error.code`). Single source so the producer (the vendor
 * transport) and every downstream consumer (proxy envelope, SDK `classifyError`)
 * agree on the slug.
 */
export const SCHEMA_TOO_COMPLEX_REASON = 'schema_too_complex';

/**
 * True when a non-OK 4xx body (or a 200-embedded error) is the upstream
 * rejecting a `response_format.json_schema` as too complex for its constrained-
 * decoding engine, rather than a malformed request. Several upstreams surface
 * this differently:
 *   - Gemini (direct or via OpenRouter): `"too many states for serving"`,
 *     `"schema is too complex"`, `"exceeds the maximum number of ... states"`.
 *   - OpenAI-shaped vendors: `"response_format.json_schema"` invalid /
 *     `"schema is too large"` / `"too many enum values"` / constrained-decoding
 *     ceiling messages.
 * These are NOT payload bugs (the JSON-Schema is structurally valid) and a
 * DIFFERENT vendor can serve the SAME schema — so the cascade fails over, but
 * the proxy surfaces a deterministic TERMINAL `schema_too_complex` 4xx when
 * EVERY candidate rejects it (rather than a misleading 429). Deliberately narrow
 * so a generic `"invalid request"` 400 stays a normal request-error.
 */
export function isSchemaComplexityBody(text: string | undefined | null): boolean {
  if (!text) return false;
  // Must mention a schema/structured-output construct AND a complexity/limit
  // signal — keeps a plain malformed-payload 400 out of this bucket.
  const mentionsSchema = /schema|response_format|structured\s+output|constrained|grammar|states\s+for\s+serving/i.test(text);
  if (!mentionsSchema) return false;
  return /too\s+complex|too\s+many\s+states|too\s+many\s+enum|too\s+large|maximum\s+number\s+of|exceeds?\s+the\s+maximum|state\s+limit|nesting\s+(depth|too\s+deep)|too\s+deeply\s+nested/i.test(
    text,
  );
}

/** The retryable error of a capacity/billing body ({@link isCapacityLimitBody}), tagged 429 whatever status it came with. */
export function capacityLimitError(vendorId: string, model: string, status: number, errText: string): VendorRetryableError {
  return new VendorRetryableError(vendorId, model, 429, `${CAPACITY_LIMIT_MARKER} (upstream ${status}): ${errText.slice(0, 200)}`);
}

/**
 * Classify a would-be-FATAL 4xx the shared way and throw: a capacity/billing
 * limit ({@link isCapacityLimitBody}) becomes a **retryable** error tagged 429
 * so the cascade fails over to another vendor AND `recordFailure` cools this one
 * (a usage cap recovers later, exactly like a rate limit); a genuine malformed
 * request stays fatal. Single source so every vendor agrees on the boundary.
 * Always throws — return type `never`.
 */
export function throwClassified4xx(
  vendorId: string,
  model: string,
  status: number,
  errText: string,
): never {
  if (isContextOverflowBody(errText)) {
    throw new VendorRetryableError(vendorId, model, 413, `context window exceeded (upstream ${status}): ${errText.slice(0, 200)}`);
  }
  // Schema-too-complex is checked FIRST: it rides on a 400 (so the fatal branch
  // below would wrongly hard-fail the run) but a DIFFERENT vendor can serve the
  // same schema, so it must cascade — and carry the `schema` class so an
  // all-schema cascade surfaces a terminal `schema_too_complex` 4xx, not a 429.
  if (isSchemaComplexityBody(errText)) {
    throw new VendorSchemaError(vendorId, model, status, errText.slice(0, 240));
  }
  if (isCapacityLimitBody(errText)) throw capacityLimitError(vendorId, model, status, errText);
  throw new VendorFatalError(vendorId, status, errText);
}

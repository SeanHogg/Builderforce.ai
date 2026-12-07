/**
 * The ONE place a request reaches the Stripe API with the secret key.
 *
 * Every Stripe call used to hand-write its own `fetch`, its own `Bearer` header and its
 * own error unwrap; the card-validation checkout and the Connect/detach calls did it
 * WITHOUT an `Idempotency-Key`, so a retried request could create a second session. Auth,
 * form-encoding and the idempotency header now live here, and nothing else in `api/src`
 * may spell `Bearer ${secretKey}` for Stripe.
 *
 * Two entry points, one `fetch`:
 *  - {@link stripeRequest} returns the raw `Response`, for the callers whose status codes
 *    MEAN something (404 = already clean, 400 = already detached, 404 = not our intent).
 *  - {@link stripePost} is the common form-POST that throws `"<failure>: <stripe message>"`.
 */

type StripeMethod = 'GET' | 'POST' | 'DELETE';

interface StripeRequestInit {
  method?: StripeMethod;
  /** Form-encoded body (POST). */
  params?: URLSearchParams;
  /** Sent on mutating calls only — Stripe ignores it on GET. */
  idempotencyKey?: string;
}

/** The single authenticated Stripe `fetch`. */
export function stripeRequest(secretKey: string, url: string, init: StripeRequestInit = {}): Promise<Response> {
  const method = init.method ?? 'GET';
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(init.params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(method !== 'GET' && init.idempotencyKey ? { 'Idempotency-Key': init.idempotencyKey } : {}),
    },
    ...(init.params ? { body: init.params.toString() } : {}),
  });
}

/** `"<failure>: <Stripe error message | status>"`. A body that is not Stripe's JSON error (a proxy page) leaves the status. */
async function stripeFailure(res: Response, failure: string): Promise<Error> {
  const body = await res.text();
  const message = body.trimStart().startsWith('{') ? (JSON.parse(body) as { error?: { message?: string } }).error?.message : undefined;
  return new Error(`${failure}: ${message ?? res.status}`);
}

/** ONE form-encoded POST: throws `"<failure>: <Stripe error message | status>"` when not ok. */
export async function stripePost<T>(
  secretKey: string,
  url: string,
  params: URLSearchParams,
  failure: string,
  idempotencyKey?: string,
): Promise<T> {
  const res = await stripeRequest(secretKey, url, { method: 'POST', params, idempotencyKey });
  if (!res.ok) throw await stripeFailure(res, failure);
  return await res.json() as T;
}

/** ONE authenticated GET: the parsed body, or null on 404 (no such object); throws `"<failure>: <message | status>"` otherwise. */
export async function stripeGet<T>(secretKey: string, url: string, failure: string): Promise<T | null> {
  const res = await stripeRequest(secretKey, url);
  if (res.status === 404) return null;
  if (!res.ok) throw await stripeFailure(res, failure);
  return await res.json() as T;
}

/**
 * A stable idempotency key for a call that has no business id of its own: the SAME
 * request (same `scope`, same encoded params) maps to the SAME key, so a retry or a
 * double-click is refused at the processor; a request with different params gets a
 * different key (Stripe rejects a reused key with changed params).
 *
 * `hourly` adds an hour bucket for calls that mint an expiring object (a Checkout
 * session lives 24h, an onboarding link minutes): a key is remembered by Stripe for 24h,
 * so without the bucket a returning user would be handed an almost-expired session.
 */
export async function derivedIdempotencyKey(
  scope: string,
  material: string,
  opts: { hourly?: boolean; now?: number } = {},
): Promise<string> {
  const bucket = opts.hourly ? `:${Math.floor((opts.now ?? Date.now()) / 3_600_000)}` : '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${material}${bucket}`));
  const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `builderforce-${scope}-${hex.slice(0, 32)}`;
}

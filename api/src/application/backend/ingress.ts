/**
 * ONE inbound-request executor for project backends, addressed two ways.
 *
 * A handler spec used to be reachable at exactly one URL: `/hooks/<token>/<route>`,
 * an opaque address suitable for pasting into a provider console and useless for
 * anything else. A person who had just published a site could not call their own
 * backend from their own page without hard-coding a token into client-side
 * JavaScript, so a published site could store a form submission and do nothing
 * else — the "a site cannot run server code" residual.
 *
 * This module is that dispatch, lifted out of the route so both addresses run it:
 *
 *   provider console →  api.builderforce.ai/hooks/<token>/<route>
 *   the site itself  →  <site-host>/api/<route>          (same handlers, same rules)
 *
 * Everything that makes the public path safe — the rate limit, the body cap, the
 * declared signature verification, the header allow-list, the step budget, the
 * request log — lives HERE rather than in either caller, so a second address
 * cannot be a second, weaker security posture. That was the whole risk in giving
 * handlers a friendlier URL.
 *
 * ── AND WHY A THIRD CALLER — THE BROWSER — IS OPT-IN ────────────────────────
 * Both addresses above were built for callers that never preflight: a provider's
 * webhook, and the site's own same-origin pages. A frontend hosted ANYWHERE ELSE
 * is a browser making a cross-origin call, and it gets nothing unless the
 * handler's spec names its origin in `cors`. The preflight is answered here,
 * before method matching and before verification, so a browser asking permission
 * never runs a handler's steps.
 *
 * ── WHY A FAILURE STILL RETURNS 200 ─────────────────────────────────────────
 * An unmatched route or a failed verification is 4xx: the caller's problem to
 * see. But once a handler is MATCHED and VERIFIED, a step failing inside it
 * returns the handler's normal reply anyway (see handlerRuntime's failure
 * posture). A 500 to Twilio mid-call drops the call and mid-message triggers a
 * retry storm; a degraded but well-formed reply does not. Failed collection
 * writes are the exception and return an error status.
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { checkSlidingWindow } from '../ratelimit/slidingWindow';
import { loadProjectSecretValues, redactSecretValues } from '../secrets/projectSecrets';
import { loadHandlersCached, projectDisplayName, recordBackendRequest, type RequestVerdict } from './index';
import { BODYLESS_STATUSES, executeHandler } from './handlerRuntime';
import { allowedCorsOrigin, type HandlerSpec } from './handlerSpec';
import { normaliseIngressRoute, resolveIngressHandler } from './ingressRoute';
import { readableHeaders, readBody } from './ingressRequestInput';
import { verifyIngressRequest } from './ingressVerification';
import { ingressRuntimeDeps } from './ingressRuntimeDeps';

// Kept on this module for the tracked ingress.test.ts, which imports it from here.
export { ingressRuntimeDeps } from './ingressRuntimeDeps';

/**
 * Requests per minute accepted per ingress address.
 *
 * What this caps is a flood at a VALID address, where each request costs a
 * handler lookup and a verified one can spend a connector call or an LLM step.
 *
 * 300/min is deliberately well above real provider throughput — Twilio sends at
 * one message per second per number by default, so this covers a project with
 * several numbers plus a status callback for each — and well below a rate that
 * could drain an account's balance before anyone notices.
 */
export const INGRESS_RPM = 300;

/**
 * How long a browser may cache one preflight answer.
 *
 * Ten minutes, not a day: the allow-list lives in a canvas file a collaborator
 * can edit, and a REMOVED origin that keeps working for the rest of the day is
 * an allow-list that does not mean what it says. Ten minutes still collapses a
 * chatty page's preflights to roughly one.
 */
const CORS_MAX_AGE_SECONDS = 600;

/**
 * Response headers that let the caller's browser hand the reply to the page.
 *
 * `Vary: Origin` is emitted whenever the handler declares an allow-list AT ALL,
 * including for a caller it refuses — otherwise a cache could serve the refused
 * (header-less) answer to an origin that IS allowed, or the reverse.
 */
function corsResponseHeaders(handler: HandlerSpec, request: Request): Record<string, string> {
  if (!handler.cors?.length) return {};
  const allow = allowedCorsOrigin(handler, request.headers.get('origin'));
  return { Vary: 'Origin', ...(allow ? { 'Access-Control-Allow-Origin': allow } : {}) };
}

/** Who the request is for, and how it addressed them. */
export interface IngressTarget {
  projectId: number;
  tenantId: number;
  /**
   * Absolute base a handler's `{{project.ingressUrl}}` renders to. Differs per
   * address on purpose: a callback URL built on the site's own origin must come
   * back to the site's own origin, or Twilio's `<Gather action>` would bounce a
   * live call onto a different host mid-call.
   */
  ingressUrl: string;
  /** Rate-limit bucket. Per address, so a site flood cannot 429 the webhooks. */
  rateLimitKey: string;
}

export type IngressResult =
  /** No handler claims this route — the caller decides what that means. */
  | { matched: false; detail: string }
  | { matched: true; response: Response };

/**
 * Run one inbound request against the project's canvas handlers.
 *
 * `route` is the path AFTER whichever prefix addressed us, already normalised by
 * the caller — the two addresses have different prefixes and only the caller
 * knows how long its own is.
 */
export async function dispatchIngressRequest(args: {
  env: Env & { UPLOADS?: R2Bucket };
  db: Db;
  target: IngressTarget;
  request: Request;
  route: string;
}): Promise<IngressResult> {
  const { env, db, target, request } = args;
  const started = Date.now();
  const path = normaliseIngressRoute(args.route);
  const { route } = path;
  const method = request.method.toUpperCase();

  if (!env.UPLOADS) {
    return { matched: true, response: new Response('Storage not configured', { status: 503 }) };
  }

  // Secrets are loaded further down, and only for verification; anything this
  // request RECORDS about itself (a handler's thrown message, a failed step's error)
  // is scrubbed of them first, so a secret can never reach the request log.
  let secretValues: Record<string, string> = {};
  const finish = async (status: number, verdict: RequestVerdict, error?: string): Promise<void> => {
    await recordBackendRequest(db, {
      projectId: target.projectId,
      tenantId: target.tenantId,
      route,
      method,
      statusCode: status,
      verdict,
      durationMs: Date.now() - started,
      ...(error ? { error: redactSecretValues(error, secretValues) } : {}),
    });
  };

  // Cap the flood BEFORE the handler read and any step execution — the point of
  // the limit is that an over-rate request costs nothing. A 429 with `Retry-After`
  // is also the answer a provider handles best: Twilio backs off and re-delivers
  // rather than treating the message as permanently failed.
  const limited = await checkSlidingWindow(env, target.rateLimitKey, INGRESS_RPM).catch((error) => {
    reportCaughtError(error, { source: 'application/backend/ingress.ts', operation: 'ingressRateLimit' });
    return null;
  });
  if (limited && !limited.allowed) {
    // No CORS headers here on purpose: knowing whether this caller is allowed
    // means reading the handler specs, and the point of checking the limit first
    // is that an over-rate request costs nothing. A browser sees an opaque
    // failure; `Retry-After` is for the providers this limit exists to pace.
    await finish(429, 'rate-limited', `Over ${INGRESS_RPM} requests/minute for this ingress`);
    return {
      matched: true,
      response: new Response('Too many requests', {
        status: 429,
        headers: { 'Retry-After': String(limited.retryAfterSeconds) },
      }),
    };
  }

  const { specs, errors, retired = [] } = await loadHandlersCached(env, env.UPLOADS, target.projectId);

  // A CORS preflight asks about a method it is not using. Resolve the handler
  // against the method the browser INTENDS, so `Access-Control-Request-Method:
  // POST` is answered by the handler that will actually run.
  const preflightMethod =
    method === 'OPTIONS' ? request.headers.get('access-control-request-method')?.trim().toUpperCase() || null : null;

  const resolved = resolveIngressHandler(specs, retired, path, preflightMethod ?? method);
  // SEC-G021: a retired route is answered 410 Gone — before the preflight, so not even
  // a CORS answer is given for it.
  if (resolved.kind === 'retired') {
    const detail = 'This endpoint was retired; the proof console now lives in the admin console.';
    await finish(410, 'error', detail);
    return {
      matched: true,
      response: new Response(JSON.stringify({ error: detail }), {
        status: 410,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    };
  }
  if (resolved.kind === 'none') {
    // A broken spec for this exact route is the likeliest reason a handler is
    // "missing", so say so rather than reporting a bare 404 the author will
    // spend an afternoon on.
    const broken = errors.find((e) => e.path.includes(route.replace(/^\//, '')));
    const detail = broken
      ? `Handler ${broken.path} did not parse: ${broken.reason}`
      : `No handler for ${preflightMethod ?? method} ${route}`;
    await finish(404, 'no-handler', detail);
    return { matched: false, detail };
  }
  const { spec: handler, params } = resolved.match;

  // ── Preflight, answered BEFORE verification and before a single step ───────
  // A preflight carries neither the real body nor the provider's signature, so
  // running it as a normal request would fail verification on a signed handler
  // and — on an `ANY` handler, which claims OPTIONS too — would spend an LLM
  // call and a connector action to answer a question the browser asked only to
  // find out whether it may send the real one.
  if (preflightMethod) {
    const allow = allowedCorsOrigin(handler, request.headers.get('origin'));
    if (!allow) {
      // Refused with a body that says why: a preflight failure otherwise reaches
      // the developer as a bare "CORS error" with nothing to act on.
      const detail = `Origin ${request.headers.get('origin') ?? '(none)'} is not in this handler's cors list`;
      await finish(403, 'unverified', detail);
      return { matched: true, response: new Response(detail, { status: 403, headers: { Vary: 'Origin' } }) };
    }
    // The requested headers are echoed rather than fixed: the browser is the one
    // enforcing this list, and a handler cannot know which headers a caller's
    // client library adds. `content-type` is the floor, because that alone is
    // what turns a simple request into a preflighted one.
    const requestedHeaders = request.headers.get('access-control-request-headers');
    await finish(204, 'ok');
    return {
      matched: true,
      response: new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': allow,
          'Access-Control-Allow-Methods': handler.method === 'ANY' ? preflightMethod : handler.method,
          'Access-Control-Allow-Headers': requestedHeaders?.trim() || 'content-type',
          'Access-Control-Max-Age': String(CORS_MAX_AGE_SECONDS),
          Vary: 'Origin, Access-Control-Request-Headers',
        },
      }),
    };
  }

  // From here the handler is known, so every reply can carry the headers that
  // let the caller's page SEE it — including the failures. A 403 the browser
  // hides is a debugging session spent on the wrong problem.
  const cors = corsResponseHeaders(handler, request);

  const parsed = await readBody(request);
  if ('tooLarge' in parsed) {
    await finish(413, 'error', 'Request body too large');
    return { matched: true, response: new Response('Request body too large', { status: 413, headers: cors }) };
  }

  // Secrets are loaded ONLY for verification and never enter the template scope
  // — see the scope note in handlerSpec.ts.
  const secrets =
    handler.verify === 'none' ? {} : await loadProjectSecretValues(db, env, target.tenantId, target.projectId);
  secretValues = secrets;

  const verified = await verifyIngressRequest(handler, request, parsed, secrets);
  if (!verified.ok) {
    await finish(403, 'unverified', verified.reason);
    return { matched: true, response: new Response(verified.reason, { status: 403, headers: cors }) };
  }

  const url = new URL(request.url);
  try {
    const execution = await executeHandler(
      handler,
      {
        body: parsed.body,
        query: Object.fromEntries(url.searchParams.entries()),
        headers: readableHeaders(request),
        project: {
          id: target.projectId,
          name: await projectDisplayName(db, target.tenantId, target.projectId),
          ingressUrl: target.ingressUrl,
        },
        params,
      },
      ingressRuntimeDeps(env, db, target.tenantId, target.projectId, request),
    );

    const failed = execution.steps.filter((s) => !s.ok && !s.skipped);
    await finish(
      execution.status,
      failed.length ? 'error' : 'ok',
      failed.length ? failed.map((s) => `${s.id}: ${s.error}`).join('; ') : undefined,
    );
    return {
      matched: true,
      response: new Response(BODYLESS_STATUSES.includes(execution.status) ? null : execution.body, {
        status: execution.status,
        headers: { ...execution.headers, ...cors },
      }),
    };
  } catch (error) {
    reportCaughtError(error, { source: 'application/backend/ingress.ts', operation: `handler:${handler.name}` });
    await finish(500, 'error', error instanceof Error ? error.message : 'Handler failed');
    return { matched: true, response: new Response('Handler failed', { status: 500, headers: cors }) };
  }
}

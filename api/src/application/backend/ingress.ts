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
 * retry storm; a degraded but well-formed reply does not.
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { executeConnectorAction } from '../connectors/connectorRuntime';
import { completeForTenant } from '../llm/tenantProxy';
import { readProxyChoice } from '../llm/LlmProxyService';
import { readTenantEntities } from './entityRead';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { checkSlidingWindow } from '../ratelimit/slidingWindow';
import { loadProjectSecretValues, redactSecretValues } from '../secrets/projectSecrets';
import { listSiteRecordsForHandler } from '../ide/siteData';
import { loadHandlersCached, projectDisplayName, recordBackendRequest, type RequestVerdict } from './index';
import { executeHandler, type HandlerRuntimeDeps } from './handlerRuntime';
import { allowedCorsOrigin, matchHandler, type HandlerSpec } from './handlerSpec';
import {
  VERIFY_SECRET_NAME,
  VERIFY_SIGNATURE_HEADER,
  verifyShopifySignature,
  verifySharedSecret,
  verifyStripeSignature,
  verifyTwilioSignature,
} from './webhookVerification';

/** Headers a handler template may read. An allow-list, so an author cannot
 *  accidentally echo an Authorization header or a provider signature into a
 *  reply that goes back out over SMS. */
const READABLE_HEADERS = new Set([
  'content-type',
  'user-agent',
  'x-forwarded-for',
  'cf-connecting-ip',
  'cf-ipcountry',
  'accept-language',
]);

/** Inbound bodies are capped well below a webhook's realistic size — an oversized
 *  body on a public endpoint is an attack, not a message. */
const MAX_BODY_BYTES = 128 * 1024;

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

interface ParsedBody {
  body: Record<string, unknown>;
  formParams: Array<[string, string]>;
  rawBody: string;
  isForm: boolean;
}

async function readBody(request: Request): Promise<ParsedBody | { tooLarge: true }> {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    return { body: {}, formParams: [], rawBody: '', isForm: false };
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return { tooLarge: true };

  const contentType = request.headers.get('content-type') ?? '';
  const isForm = contentType.includes('application/x-www-form-urlencoded');
  if (isForm) {
    const formParams = [...new URLSearchParams(raw).entries()];
    const body: Record<string, unknown> = {};
    // Last value wins for the scope object (a template wants ONE value), while
    // `formParams` keeps every occurrence because the signature is computed over
    // all of them.
    for (const [k, v] of formParams) body[k] = v;
    return { body, formParams, rawBody: raw, isForm: true };
  }
  if (!raw) return { body: {}, formParams: [], rawBody: '', isForm: false };
  try {
    const parsed = JSON.parse(raw);
    return {
      body: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : { value: parsed },
      formParams: [],
      rawBody: raw,
      isForm: false,
    };
  } catch {
    return { body: { raw }, formParams: [], rawBody: raw, isForm: false };
  }
}

/** Verify the request per the handler's declared kind. */
async function verifyRequest(
  handler: HandlerSpec,
  request: Request,
  parsed: ParsedBody,
  secrets: Record<string, string>,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const header = (name: string) => request.headers.get(name);
  // A handler may name its OWN secret — Stripe issues one per endpoint, so the
  // kind's single default name can only ever verify one of several endpoints.
  const secretFor = (kind: Exclude<typeof handler.verify, 'none'>) =>
    secrets[handler.verifySecret ?? VERIFY_SECRET_NAME[kind]] ?? '';

  switch (handler.verify) {
    case 'none':
      return { ok: true };
    case 'twilio':
      return verifyTwilioSignature({
        url: request.url,
        signature: header(VERIFY_SIGNATURE_HEADER.twilio),
        authToken: secretFor('twilio'),
        formParams: parsed.formParams,
        rawBody: parsed.rawBody,
        isForm: parsed.isForm,
      });
    case 'stripe':
      return verifyStripeSignature({
        signature: header(VERIFY_SIGNATURE_HEADER.stripe),
        secret: secretFor('stripe'),
        rawBody: parsed.rawBody,
      });
    case 'shopify':
      return verifyShopifySignature({
        signature: header(VERIFY_SIGNATURE_HEADER.shopify),
        secret: secretFor('shopify'),
        rawBody: parsed.rawBody,
      });
    case 'shared-secret':
      // GitHub's header name is accepted too: a customer wiring a GitHub webhook
      // has no way to rename it, and the payload format is identical.
      return verifySharedSecret({
        signature: header(VERIFY_SIGNATURE_HEADER['shared-secret']) ?? header('x-hub-signature-256'),
        secret: secretFor('shared-secret'),
        rawBody: parsed.rawBody,
      });
  }
}

/**
 * Runtime dependencies bound to one project.
 *
 * The connector step runs as `actorKind: 'agent'` against the TENANT's
 * connections — a project backend is acting on the tenant's behalf, and reusing
 * `executeConnectorAction` means the SSRF guard, credential decryption, redaction
 * and call log all apply to a webhook-driven call exactly as they do to an agent's.
 *
 * The `read` dependency is what makes the site's datastore two-way. `siteData`
 * deliberately exposes NO public read endpoint — a collection is write-only from
 * the internet, because a signup form that anyone can enumerate is a leak. A
 * handler is not the internet: it runs server-side, its output is shaped by a
 * spec the tenant wrote, and it is the intended way to build a page out of
 * collected data.
 */
export function ingressRuntimeDeps(env: Env, db: Db, tenantId: number, projectId: number): HandlerRuntimeDeps {
  return {
    async llm(args) {
      const result = await completeForTenant(
        env,
        tenantId,
        {
          messages: [
            ...(args.system ? [{ role: 'system' as const, content: args.system }] : []),
            { role: 'user' as const, content: args.prompt },
          ],
          temperature: args.temperature ?? 0.4,
          max_tokens: args.maxTokens ?? 400,
          useCase: 'project_backend_handler',
        },
        { meterUseCase: 'project_backend_handler' },
      );
      if (result.response.status >= 400) return '';
      return (await readProxyChoice(result)).content;
    },

    callConnector(args) {
      return executeConnectorAction({
        db,
        env,
        tenantId,
        connectorKey: args.connector,
        actionKey: args.actionKey,
        input: args.input,
        connectionId: args.connectionId ?? null,
        actorKind: 'agent',
      });
    },

    readCollection(args) {
      return listSiteRecordsForHandler({
        db,
        tenantId,
        projectId,
        collectionName: args.collection,
        limit: args.limit,
        match: args.match,
      });
    },

    /**
     * The tenant's own domain objects. Scoped to `tenantId` from the SITE record
     * the caller already resolved — never from anything the spec or the request
     * could influence, which is what keeps a handler authored inside one tenant
     * from reading another. What a spec may vary is the filter, and only within
     * the `(domain, kind)` pair it declared. See `entityRead.ts`.
     */
    readEntities(args) {
      return readTenantEntities(db, env, tenantId, args);
    },
  };
}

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
  const route = (args.route.replace(/\/+$/, '') || '/').toLowerCase();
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

  const handler = matchHandler(specs, route, preflightMethod ?? method);
  // SEC-G021: the retired public proof consoles leaked requester / cohort contacts.
  // `loadHandlers` keeps them out of `specs` (so an export never carries them either);
  // here they are matched only to answer 410 Gone — before the preflight, so not even a
  // CORS answer is given for them.
  if (!handler && matchHandler(retired, route, preflightMethod ?? method)) {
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
  if (!handler) {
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

  const verified = await verifyRequest(handler, request, parsed, secrets);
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
        headers: Object.fromEntries(
          [...request.headers.entries()].filter(([k]) => READABLE_HEADERS.has(k.toLowerCase())),
        ),
        project: {
          id: target.projectId,
          name: await projectDisplayName(db, target.tenantId, target.projectId),
          ingressUrl: target.ingressUrl,
        },
      },
      ingressRuntimeDeps(env, db, target.tenantId, target.projectId),
    );

    const failed = execution.steps.filter((s) => !s.ok && !s.skipped);
    await finish(
      execution.status,
      failed.length ? 'error' : 'ok',
      failed.length ? failed.map((s) => `${s.id}: ${s.error}`).join('; ') : undefined,
    );
    return {
      matched: true,
      response: new Response(execution.body, {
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

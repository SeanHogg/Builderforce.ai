/**
 * The Worker's non-routed entry behaviour, split out of the composition root (`index.ts`) so that file only wires
 * the app: the CORS preflight answer (given WITHOUT building the app, so a preflight never needs the database), the
 * inbound-email handler, and the CORS'd JSON answer for a throw that escaped the app.
 */
import type { Env } from '../env';
import { isDatabaseUnavailable } from '../application/shared/databaseAvailability';
import { runInRequestScope } from '../application/shared/requestScope';
import { reportCaughtError, reportUnhandledError } from '../application/observability/caughtErrorReporter';
import { ALLOWED_METHODS, ALLOWED_REQUEST_HEADERS, EXPOSED_HEADERS, reportRefusedOrigin, resolveAllowedOrigin } from './middleware/cors';
import { errorResponseBody } from './middleware/errorResponse';
import { errorMessageOf } from '../domain/shared/errors';

/** Minimal shape of a Cloudflare Email Routing message — typed locally so the
 *  build doesn't require the email-message types to be installed. */
export interface ForwardableEmailLike {
  readonly from: string;
  readonly to: string;
  readonly headers?: { get?: (name: string) => string | null };
  readonly raw?: unknown;
}

/**
 * The answer to an `OPTIONS` request, without building the app so we never require NEON_DATABASE_URL for a preflight.
 * The SAME decision `corsMiddleware` makes on the real response — a preflight that answered `*` to an origin the
 * response then refuses is what turns a config mismatch into "No 'Access-Control-Allow-Origin' header is present" on
 * every endpoint. A refusal is a 403 here exactly as it is there.
 */
export function preflightResponse(request: Request, env: Env, ctx: ExecutionContext): Response {
  const origin = request.headers.get('Origin');
  const pathname = new URL(request.url).pathname;
  const allow = resolveAllowedOrigin(origin, env.CORS_ORIGINS, pathname);
  if (allow === null) {
    reportRefusedOrigin({
      origin,
      pathname,
      corsOrigins: env.CORS_ORIGINS,
      // This runs before the app, so there is no ambient request context to
      // deliver through — hand it one, or the report never leaves the console.
      runtime: { env, method: 'OPTIONS', path: pathname, waitUntil: (task) => ctx.waitUntil(task) },
    });
    return new Response(null, { status: 403 });
  }
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': allow,
      'Access-Control-Allow-Methods': ALLOWED_METHODS,
      // SDK-emitted custom headers must be in this list or the browser
      // will block the preflight: `Idempotency-Key`, `X-Emulation-Token` (admin emulation flow),
      // `X-AgentHost-Signature` (agentHost-relay HMAC).
      'Access-Control-Allow-Headers': ALLOWED_REQUEST_HEADERS,
      // Shared list — the middleware sets the SAME value on the actual
      // response, which is the placement browsers actually honour.
      'Access-Control-Expose-Headers': EXPOSED_HEADERS,
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  });
}

/**
 * Cloudflare Email Routing handler — receives inbound mail for addressed `inbound-email` workflow triggers
 * (local-part = trigger token). Requires the Email Routing binding to be provisioned (see Gap Register).
 */
export async function handleEmailMessage(message: ForwardableEmailLike, env: Env, ctx: ExecutionContext): Promise<void> {
  return runInRequestScope({
    env,
    method: 'EMAIL',
    path: `email:${message.to}`,
    waitUntil: (task) => ctx.waitUntil(task),
  }, async () => {
    ctx.waitUntil((async () => {
      let text = '';
      try {
        if (message.raw) text = await new Response(message.raw as ReadableStream).text();
      } catch (error) { /* best-effort body read */
        reportCaughtError(error, { source: 'presentation/workerEntry.ts', operation: 'email' });
      }
      // Loaded on first mail, not at Worker startup: the workflow dispatch graph behind it is large
      // and the entry's module evaluation counts against Cloudflare's startup CPU limit (deploy 10021).
      const { handleInboundEmail } = await import('../application/workflow/inboundEmail');
      const result = await handleInboundEmail(env, {
        to: message.to,
        from: message.from,
        subject: message.headers?.get?.('subject') ?? undefined,
        text,
      });
      if (!result.ok) console.warn('[email:wf-trigger] not dispatched:', result.error);
    })().catch((error) => reportCaughtError(error, {
      source: 'presentation/workerEntry.ts',
      operation: 'email workflow trigger',
    })));
  });
}

/**
 * The answer to a throw that escaped the composition root or Hono. buildApp() (DB/client construction, service
 * wiring) and any escaped throw would otherwise bubble to the Workers runtime as a bare Error 1101 page WITH NO CORS
 * HEADERS — which browsers surface as a misleading "No Access-Control-Allow-Origin header is present" on EVERY
 * endpoint at once, hiding the real 500. A CORS'd JSON 500 lets the browser read the actual failure.
 *
 * The report is deliberately NOT awaited: the durable sink is a Postgres write, and the failure this exists for is
 * frequently Postgres itself being unreachable or slow, so awaiting it spent the isolate's remaining budget on a
 * report instead of the response (a budget overrun is a HEADERLESS 1102). `waitUntil` keeps it durable. A database
 * outage is answered (503 database_unavailable, through the SAME `errorResponseBody` the app's errorHandler uses).
 */
export function fatalFetchResponse(err: unknown, request: Request, env: Env, ctx: ExecutionContext): Response {
  const outage = isDatabaseUnavailable(err);
  const report = reportUnhandledError(err, {
    source: 'presentation/workerEntry.ts',
    operation: 'top-level fetch',
  }, {
    env,
    method: request.method,
    path: new URL(request.url).pathname,
  });
  try {
    ctx.waitUntil(report);
  } catch {
    // No executionCtx (some test harnesses). The report is already
    // best-effort internally; never let scheduling it fail the response.
    void report;
  }
  const origin = request.headers.get('Origin');
  const allow = resolveAllowedOrigin(origin, env.CORS_ORIGINS, new URL(request.url).pathname);
  const message = errorMessageOf(err);
  const answer = outage ? errorResponseBody(err) : { status: 500, body: { error: message } };
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: {
      'Content-Type': 'application/json',
      // Only for an origin the app itself would answer. A refused origin gets
      // the same (headerless) treatment it gets from every other response —
      // the error path is not a hole in the allow-list.
      ...(allow ? { 'Access-Control-Allow-Origin': allow } : {}),
      'Access-Control-Expose-Headers': 'x-request-id',
      Vary: 'Origin',
    },
  });
}

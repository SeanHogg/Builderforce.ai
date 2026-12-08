/**
 * Cloudflare Worker entry point – api.builderforce.ai
 *
 * All infrastructure dependencies are wired per-request via a factory so
 * each Worker invocation gets its own short-lived Neon connection.
 *
 * Layer order (outermost → innermost):
 *   Presentation → Application → Domain ← Infrastructure
 *
 * This file is only the entry: port bindings, the Durable Object re-exports wrangler binds to,
 * and the `fetch`/`email` handlers. The composition root is `composition/` — services in
 * `appServices.ts`, the middleware stack in `appMiddleware.ts`, and the ordered route groups in
 * `routeMountGroups.ts`.
 */
import { Hono } from 'hono';
import type { Env, HonoEnv } from './env';

import { buildAppServices } from './composition/appServices';
import { mountAppMiddleware } from './composition/appMiddleware';
import { ROUTE_MOUNT_GROUPS } from './composition/routeMountGroups';
import { addCorsToResponse } from './presentation/middleware/cors';
import { errorHandler }   from './presentation/middleware/errorHandler';
import { fatalFetchResponse, handleEmailMessage, preflightResponse } from './presentation/workerEntry';
import { cachedApp } from './presentation/appCache';
import { bindAutoWindow } from './application/credits/autoWindowPort';
import { tenantWindowAutoPort } from './application/ratelimit/tenantWindows';
import {
  configureCaughtErrorReporter,
} from './application/observability/caughtErrorReporter';
import { persistCaughtError } from './infrastructure/observability/persistCaughtError';
import { configureDomainFailureSinks } from './application/observability/domainFailureSinks';
import { inProcessRouteReplay } from './application/llm/replayApp';
import { configureRouteReplay } from './application/llm/routeReplay';
import { stripGatewayPrefix } from './presentation/gatewayPrefix';
import { registerActivityOperationHooks } from './application/operations/activityOperationHooks';

configureCaughtErrorReporter(persistCaughtError);
configureDomainFailureSinks();
// The activity log fires the operations engine through a listener port (the sites Worker registers none).
registerActivityOperationHooks();

// Bind the RouteReplay port for THIS Worker: a builtin MCP tool call replays an
// `/api/*` route IN-PROCESS through the app. The gateway Worker binds the same
// port to its `API` service binding instead (src/gatewayWorker.ts) — that is the
// split that keeps it from importing the composition root. Configured once here,
// at module load, so every route the app mounts shares the one binding.
configureRouteReplay(inProcessRouteReplay);

// Bind the AutoWindow port: Auto's rolling 5-hour request window lives in the tenant's
// rate-limiter Durable Object (open until bound; inert without the TENANT_RATE_LIMITER binding).
bindAutoWindow(tenantWindowAutoPort);

// Durable Objects (must be re-exported so the Workers runtime can instantiate them)
export { AgentHostRelayDO } from './infrastructure/relay/AgentHostRelayDO';
export { SessionRoomDO } from './infrastructure/relay/SessionRoomDO';
export { CeremonyRoomDO } from './infrastructure/relay/CeremonyRoomDO';
export { GuestRoomDO } from './infrastructure/relay/GuestRoomDO';
export { AnalysisRunnerDO } from './infrastructure/relay/AnalysisRunnerDO';
export { CloudRunnerDO } from './infrastructure/relay/CloudRunnerDO';
export { ProjectEvermindCoordinatorDO } from './infrastructure/relay/ProjectEvermindCoordinatorDO';
export { AgentContainerDO } from './infrastructure/relay/AgentContainerDO';
// Required by @cloudflare/containers for outbound interception (the sandbox egress allowlist).
export { ContainerProxy } from '@cloudflare/containers';
export { ManagedAgentHostContainerDO } from './infrastructure/relay/ManagedAgentHostContainerDO';
export { QaRunnerContainerDO } from './infrastructure/relay/QaRunnerContainerDO';
export { StageSandboxContainerDO } from './infrastructure/relay/StageSandboxContainerDO';
export { MediaJobDO } from './infrastructure/relay/MediaJobDO';
export { MediaRenderContainerDO } from './infrastructure/relay/MediaRenderContainerDO';
export { CollaborationRoomDO } from './infrastructure/relay/CollaborationRoomDO';
export { TenantRateLimiterDO } from './infrastructure/ratelimit/TenantRateLimiterDO';

// ---------------------------------------------------------------------------
// Composition root: build the full Hono app for a single request,
// injecting the concrete infrastructure implementations.
// ---------------------------------------------------------------------------

// Exported so the in-process MCP catalog can replay platform actions through the
// real /api routes (reusing their logic + role-gate authz) via `app.request(...)`.
// Imported dynamically by the catalog to avoid a static import cycle.
/**
 * THE way to get the app. `buildApp` constructs it; this returns the one already
 * built for this isolate (see {@link cachedApp}). Every entry point — the Worker
 * `fetch` handler and the in-process route replay the builtin MCP catalog uses —
 * goes through here, so the composition root is paid for once per isolate instead
 * of once per request AND once per LLM tool call.
 */
export function resolveApp(env: Env): Hono<HonoEnv> {
  return cachedApp(env, buildApp);
}

export function buildApp(env: Env): Hono<HonoEnv> {
  const services = buildAppServices(env);
  const app = new Hono<HonoEnv>();

  mountAppMiddleware(app, services.db);
  for (const mountRoutes of ROUTE_MOUNT_GROUPS) mountRoutes({ ...services, app });

  app.onError(errorHandler);
  app.notFound((c) => addCorsToResponse(c, c.json({ error: 'Not found' }, 404)));

  return app;
}

// ---------------------------------------------------------------------------
// Worker export
// ---------------------------------------------------------------------------

/**
 * Same-origin gateway prefix. Requests that arrive via `builderforce.ai/gateway/*`
 * (a Cloudflare route pointing the primary apex at this worker — see wrangler.toml)
 * carry a `/gateway` path prefix. The strip itself lives in
 * {@link ./presentation/gatewayPrefix} so BOTH this Worker and the gateway Worker
 * (src/gatewayWorker.ts) share it — `gatewayWorker` serves `/gateway/llm/*`, and
 * without the same strip those paths would not match the `/llm` mounts.
 */
export { GATEWAY_PATH_PREFIX, stripGatewayPrefix } from './presentation/gatewayPrefix';

export default {
  /** Inbound mail for addressed `inbound-email` workflow triggers (see `presentation/workerEntry.ts`). */
  email: handleEmailMessage,
  async fetch(rawRequest: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Normalize the same-origin gateway path (builderforce.ai/gateway/*) → the bare
    // API surface before anything else looks at the request. No-op for direct
    // api.builderforce.ai traffic.
    const request = stripGatewayPrefix(rawRequest);
    if (request.method === 'OPTIONS') return preflightResponse(request, env, ctx);
    // A throw that escapes the composition root or Hono is answered as a CORS'd JSON 500, never a bare 1101.
    try {
      return await resolveApp(env).fetch(request, env, ctx);
    } catch (err) {
      return fatalFetchResponse(err, request, env, ctx);
    }
  },
} satisfies ExportedHandler<Env>;

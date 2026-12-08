/**
 * The app-wide middleware stack and the two unauthenticated probes, mounted BEFORE any router.
 * Registration order is load-bearing (request scope → CORS → preview/site hosting → rate limits →
 * emulation → storage cap), so it stays one function rather than a list somebody could reorder.
 */
import type { Hono } from 'hono';
import type { HonoEnv } from '../env';
import type { Db } from '../infrastructure/database/connection';
import { API_VERSION, deployedCommit } from '../version';
import { buildOpenApiDocument } from '../openapi/apiDocument';
import { documentsPortMiddleware } from '../buildDocumentsPort';
import { corsMiddleware } from '../presentation/middleware/cors';
import { rateLimitMiddleware } from '../presentation/middleware/rateLimitMiddleware';
import { mountGatewayRateLimit } from '../presentation/middleware/gatewayRateLimit';
import { emulationMiddleware } from '../presentation/middleware/emulationMiddleware';
import { mountStorageCapGuard } from '../presentation/middleware/storageCapGuard';
import { createLrsAuthMiddleware } from '../presentation/middleware/lrsAuthMiddleware';
import { browserPreviewOrigin } from '../presentation/middleware/browserPreviewOrigin';
import { maybeHandlePreviewIngress } from '../application/runtime/previewIngress';
import { tryServeHostedSite } from '../presentation/routes/sitesRoutes';
import { canonicalApexRedirect } from '../application/ide/siteHosting';
import { runInRequestScope } from '../application/shared/requestScope';

export function mountAppMiddleware(app: Hono<HonoEnv>, db: Db): void {
  app.use('*', (c, next) => runInRequestScope({
    env: c.env,
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    waitUntil: (task) => c.executionCtx.waitUntil(task),
  }, next));

  app.use('*', corsMiddleware);

  // The documents port, published once per request; routes read it through `requestDocuments(c)`.
  app.use('*', documentsPortMiddleware);

  // Live container-preview ingress (Replit-parity phase 2, flag-gated). A request on
  // `preview.builderforce.ai` is proxied (HTTP + WebSocket) through the run's container
  // DO to a dev server it started. Inert (404) unless ingress is enabled for the run —
  // runs BEFORE site-hosting so the reserved `preview` label reaches the proxy, not R2.
  // In-browser canvas previews: the relay page, service worker, process Workers and .NET
  // bundle of the isolated preview origins (`preview.builderforce.ai`, and each app's
  // `<key>-preview.builderforce.ai` behind PREVIEW_PER_APP_ORIGINS). Answers before the
  // container ingress, which owns the rest of the shared host — and puts the preview
  // document headers on the ingress's answers too (make.md §4 W10, controls 1 and 6).
  app.use('*', browserPreviewOrigin);

  app.use('*', async (c, next) => {
    const res = await maybeHandlePreviewIngress(c.env, c.req.raw);
    if (res) return res;
    return next();
  });

  // Canonical-host redirect. The greedy `*.builderforce.ai/*` route delivers
  // hostnames owned by OTHER workers to this one — a Custom Domain does not
  // reliably beat a wildcard zone route — so `www.builderforce.ai` landed here
  // and 404'd as JSON instead of serving the frontend. Runs before site hosting
  // so a reserved alias never reaches an R2 lookup. See canonicalApexRedirect.
  app.use('*', async (c, next) => {
    const redirect = canonicalApexRedirect(c.req.raw);
    if (redirect) return redirect;
    return next();
  });

  // Published-site hosting: a request whose Host is a `<sub>.builderforce.ai`
  // hosting subdomain (delivered by the worker's wildcard route) is served
  // straight from R2 as a public website — it never touches the API routers or
  // auth. Reserved/platform hosts (api.builderforce.ai, www, …) return null from
  // subdomainFromHost and fall through to next() and normal routing.
  app.use('*', async (c, next) => {
    // `executionCtx` is unavailable in some test harnesses; without it the
    // traffic flush is awaited inline rather than skipped, so a request is
    // never served uncounted.
    let waitUntil: ((p: Promise<unknown>) => void) | undefined;
    try {
      const ctx = c.executionCtx;
      waitUntil = (p) => ctx.waitUntil(p);
    } catch {
      waitUntil = undefined;
    }
    const res = await tryServeHostedSite(c.env, c.req.raw, waitUntil);
    if (res) return res;
    return next();
  });

  // Per-tenant rate limiting. Mounted app-wide, BEFORE the routers (and their own
  // authMiddleware), so tenantId is not in context yet: the middleware resolves it
  // from the Bearer credential itself (JWT verify / cached key resolution) and the
  // plan from the KV tenant snapshot. Inert unless TENANT_RATE_LIMITER is bound.
  app.use('/api/*', rateLimitMiddleware as Parameters<typeof app.use>[1]);
  // The metered LLM gateway (`/llm/*`) and the public `/v1/*` surface (seam +
  // semantic cache) carry per-tenant billable traffic just like `/api/*`, so they
  // get the same per-tenant sliding-window limit. Mounted BEFORE their routers
  // (app.route('/llm'|'/v1', …) below) so every gateway path is throttled. The
  // middleware resolves the tenant from the machine-key/JWT bearer and falls
  // through for anonymous callers, so intentionally-public paths stay unlimited.
  mountGatewayRateLimit(app);
  // The remote MCP server runs the same billable tools as /v1/mcp/call, and is
  // reachable by any third-party MCP client, so it takes the same limit.
  app.use('/mcp',   rateLimitMiddleware as Parameters<typeof app.use>[1]);
  // The xAPI endpoint carries authenticated, externally-driven WRITES from
  // authoring tools that send neither a JWT nor a machine key — so the limiter
  // above would see an anonymous caller and fall through. `createLrsAuthMiddleware`
  // resolves the Basic credential to a tenant FIRST, which is what gives the
  // limiter something to throttle; registration order here is load-bearing.
  app.use('/xapi/*', createLrsAuthMiddleware(db) as Parameters<typeof app.use>[1]);
  app.use('/xapi/*', rateLimitMiddleware as Parameters<typeof app.use>[1]);
  // Emulation token interception — runs before authMiddleware in each router.
  // When X-Emulation-Token is present, validates the emulation JWT, enforces
  // read-only mode, and sets userId/tenantId/role from the emulation identity.
  // Not applied to /api/admin/* (emulation tokens are already blocked there).
  app.use('/api/*', emulationMiddleware as Parameters<typeof app.use>[1]);
  // Storage cap: the capped-writer routes answer 402 `storage_cap_reached` at the plan's data
  // allowance. After emulation so an emulated tenant is resolved; the route list is data.
  mountStorageCapGuard(app, db);

  // Liveness only, deliberately with NO I/O so an uptime check never wakes a database.
  // Every deeper probe is a section of application/health/platformHealth.
  app.get('/health', (c) => c.json({ status: 'ok', worker: 'api.builderforce.ai', version: API_VERSION, commit: deployedCommit(c.env) }));

  // OpenAPI 3.1 document — BuilderForce Agents-facing endpoints (P4-4)
  app.get('/api/openapi.json', (c) => c.json(buildOpenApiDocument(API_VERSION)));
}

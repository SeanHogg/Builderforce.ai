import type { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { rateLimitMiddleware } from './rateLimitMiddleware';

/**
 * Mount the per-tenant sliding-window limit on the metered gateway surface (`/llm/*` and the
 * public `/v1/*`). The ONE mount both Workers call — the API (`index.ts`) and the gateway
 * (`gatewayApp.ts`) — so a request is throttled identically whichever answers it. Must run
 * BEFORE the gateway routers are mounted. Inert unless TENANT_RATE_LIMITER is bound.
 */
export function mountGatewayRateLimit(app: Hono<HonoEnv>): void {
  app.use('/llm/*', rateLimitMiddleware as Parameters<typeof app.use>[1]);
  app.use('/v1/*', rateLimitMiddleware as Parameters<typeof app.use>[1]);
}

/**
 * Builds the full Hono app — services, middleware stack, and the ordered route groups.
 *
 * Kept OUT of the entry's static import graph on purpose: `index.ts` loads this module with a
 * dynamic `import()` on the first request, so the bundle evaluates the composition root (every
 * route group, repository and application service it reaches) lazily instead of at Worker
 * startup. Cloudflare rejects a deploy whose top-level evaluation exceeds the startup CPU limit
 * (code 10021), and the composition root is the bulk of that work.
 */
import { Hono } from 'hono';
import type { Env, HonoEnv } from '../env';
import { buildAppServices } from './appServices';
import { mountAppMiddleware } from './appMiddleware';
import { ROUTE_MOUNT_GROUPS } from './routeMountGroups';
import { addCorsToResponse } from '../presentation/middleware/cors';
import { errorHandler } from '../presentation/middleware/errorHandler';

export function buildApp(env: Env): Hono<HonoEnv> {
  const services = buildAppServices(env);
  const app = new Hono<HonoEnv>();

  mountAppMiddleware(app, services.db);
  for (const mountRoutes of ROUTE_MOUNT_GROUPS) mountRoutes({ ...services, app });

  app.onError(errorHandler);
  app.notFound((c) => addCorsToResponse(c, c.json({ error: 'Not found' }, 404)));

  return app;
}

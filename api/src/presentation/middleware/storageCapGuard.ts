/**
 * The storage-cap middleware: ONE Hono middleware that refuses the routes listed in
 * `STORAGE_CAP_WRITERS` with `402 storage_cap_reached` when the workspace is at its plan's
 * stored-data allowance. Never inline per route.
 *
 * Mounted app-wide by `mountStorageCapGuard` (index.ts calls it once, after the emulation
 * middleware). Auth runs inside each router, AFTER this middleware, so `tenantId` is usually not
 * in context yet; the guard resolves the caller's tenant itself (agent-host key or JWT, the same
 * seam span ingest uses) and passes an unauthenticated request straight through, so the route's
 * own auth answers its 401.
 *
 * The refusal is thrown as a `PlanLimitError`, which the global `errorHandler` renders as 402.
 */
import type { Hono, MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../env';
import type { DbHandle } from '../../application/shared/dbHandle';
import { assertTenantStorageAvailable } from '../../application/storage/tenantStorageCap';
import { resolveCallerTenant } from './callerTenant';
import { isStorageCapWriter } from './storageCapWriters';

export function storageCapGuard(db: DbHandle): MiddlewareHandler<HonoEnv> {
  return async (c, next) => {
    if (!isStorageCapWriter(c.req.method, c.req.path)) return next();
    const inContext = c.get('tenantId');
    const tenantId = typeof inContext === 'number' ? inContext : (await resolveCallerTenant(db, c))?.tenantId;
    if (typeof tenantId !== 'number') return next();
    await assertTenantStorageAvailable(db, tenantId, { env: c.env });
    return next();
  };
}

/** Register the guard once for every `/api` route; `STORAGE_CAP_WRITERS` decides which it acts on. */
export function mountStorageCapGuard(app: Hono<HonoEnv>, db: DbHandle): void {
  app.use('/api/*', storageCapGuard(db));
}

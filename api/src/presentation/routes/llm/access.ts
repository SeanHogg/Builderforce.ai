/**
 * Gateway auth as the LLM route modules see it. The resolution itself lives in the
 * application layer (`application/llm/gatewayAccess`); this module adds only the
 * HTTP mapping of a rejection. `presentation/routes/llmRoutes.ts` re-exports all of
 * it for the other route modules and middleware that authenticate the same way.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { requireTenantAccess, TenantAccessError, type TenantAccess } from '../../../application/llm/gatewayAccess';
import { isDatabaseUnavailable } from '../../../application/shared/databaseAvailability';

export {
  requireTenantAccess,
  resolveBearerTenantId,
  TenantAccessError,
  type TenantAccess,
} from '../../../application/llm/gatewayAccess';

/**
 * Authenticate the request, or answer why not: the tenant's access, or the Response to return.
 * The ONE spelling of the per-route `try { requireTenantAccess } catch { respondToAccessError }`
 * pair (code signal G13). A route handler gets it through `withAccess` (`./withAccess`); call this
 * directly only when something must be decided before the caller is authenticated.
 */
export async function accessOrRefusal(c: Context<HonoEnv>): Promise<TenantAccess | Response> {
  return orRefusal(c, () => requireTenantAccess(c));
}

/**
 * Run any credential check (tenant access, service token, ...) and answer its rejection through
 * `respondToAccessError`: the check's result, or the Response to return.
 */
export async function orRefusal<T>(c: Context<HonoEnv>, authenticate: () => Promise<T>): Promise<T | Response> {
  try {
    return await authenticate();
  } catch (thrown) {
    return respondToAccessError(c, thrown);
  }
}

/** Convert any throwable from `requireTenantAccess` into a Hono JSON response. */
export function respondToAccessError(c: Context<HonoEnv>, err: unknown) {
  if (err instanceof TenantAccessError) {
    return c.json({ error: err.message, code: err.code }, err.status);
  }
  // requireTenantAccess signals a bad/missing credential with a plain `Error` (verifyJwt,
  // "Missing or malformed...", revoked key) -> 401. Anything typed (ServiceUnavailableError, ...) is
  // NOT a credential failure: rethrow so the global errorHandler renders it (503 on a DB outage).
  // A drizzle-wrapped outage (`DrizzleQueryError` with the 503 as its cause, possibly re-wrapped in a
  // plain Error) is the same outage: rethrow so errorHandler unwraps it to a 503.
  if (isDatabaseUnavailable(err)) throw err;
  if (err instanceof Error && err.constructor !== Error) throw err;
  return c.json({ error: (err as Error).message || 'Unauthorized' }, 401);
}

/**
 * The pause between two tests of one connection. A test is a real call on the workspace's own
 * account, so one connection is tested at most once per window, whoever in the workspace asks.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { claimWindow } from '../../../application/ratelimit/claimWindow';
import { rateLimitedResponse } from '../../middleware/rateLimitResponse';
import type { TenantAccess } from './access';

export const CONNECTION_TEST_COOLDOWN = 'connection_test_cooldown';
const CONNECTION_TEST_WINDOW_MS = 10_000;

/** Null when `connection` (`provider:<id>` or `connection:<id>`) may be tested now, else the 429. */
export async function connectionTestCooldown(
  c: Context<HonoEnv>, access: TenantAccess, connection: string,
): Promise<Response | null> {
  const taken = await claimWindow(c.env, `${access.tenantId}:connection-test:${connection}`, CONNECTION_TEST_WINDOW_MS);
  return taken && rateLimitedResponse(c, taken, 'This connection was tested a moment ago. Try again in a few seconds.', CONNECTION_TEST_COOLDOWN);
}

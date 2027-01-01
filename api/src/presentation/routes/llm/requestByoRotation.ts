/**
 * PRD 51 D3 at the gateway: may a `byo_pool` turn ROTATE across the person's connected accounts
 * when the one it tried fails? Only when their "Auto-select another model on failover" setting
 * is on. Read once, the same way, by every completion surface (`/v1/chat/completions` and
 * `/v1/messages`), through the account-preference application port (a read-through cache,
 * invalidated by the PUT), never a table read from a route.
 *
 * Returns the call option to spread into `service.complete(..., opts)`: `{ byoNoRotation: true }`
 * when the turn must try its FIRST account only (a failure then surfaces as the gateway's own
 * error, which the client turns into the remedy banner), else nothing.
 *
 * Only a PERSON's explicit `byo_pool` turn is gated: a turn that did not choose the pool keeps
 * its funding order's own fallback, and a caller with no person behind it (an agent run, an API
 * key) has no preference to read and keeps the rotation it has always had. A failed read never
 * fails the completion: it falls to the documented default (setting off, so no rotation) and the
 * failure is reported.
 */
import type { RequestDbContext } from '../../../application/shared/dbHandle';
import type { RequestedRoutingMode } from '../../../application/llm/fundingOrder';
import type { TenantAccess } from './access';
import { readPersonBrainPreferences } from './readPersonBrainPreferences';

export async function requestByoRotation(
  c: RequestDbContext,
  access: Pick<TenantAccess, 'tenantId' | 'userId'>,
  { requested, source }: { requested?: RequestedRoutingMode; source: string },
): Promise<{ byoVendors?: string[]; byoNoRotation?: true }> {
  const userId = access.userId;
  if (requested !== 'byo_pool' || !userId) return {};
  const preferences = await readPersonBrainPreferences(c, access, source, 'readAutoSelectOnFailoverPreference');
  return {
    ...(preferences?.byoVendors?.length ? { byoVendors: preferences.byoVendors } : {}),
    ...(preferences?.autoSelectOnFailover === true ? {} : { byoNoRotation: true }),
  };
}

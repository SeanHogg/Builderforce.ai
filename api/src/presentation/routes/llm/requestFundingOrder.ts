/**
 * The cloud FUNDING ORDER for one gateway request — read once, the same way, by every
 * completion surface (`/v1/chat/completions` and `/v1/messages`).
 *
 * The rule itself is `resolveFundingOrder` (`fundingOrder.ts`): the turn's explicit
 * `routingMode`, else the person's account preference (`cloudOrder`), else inferred from
 * whether a BYO provider is configured. This is only the request half — reading the
 * preference, which happens only when the turn did not choose for itself and there is a
 * person behind the call. A failed read never fails the completion: it falls back to the
 * inference (no preference) and the failure is reported.
 */
import type { RequestDbContext } from '../../../application/shared/dbHandle';
import { resolveFundingOrder, type FundingOrder, type RequestedRoutingMode } from '../../../application/llm/fundingOrder';
import type { TenantAccess } from './access';
import { readPersonBrainPreferences } from './readPersonBrainPreferences';

interface RequestFundingOrderInput {
  /** The turn's explicit `routingMode`, when the client sent a valid one. */
  requested?: RequestedRoutingMode;
  /** At least one BYO provider is configured for the tenant. */
  byoConfigured: boolean;
  /** The calling route, for the failure report. */
  source: string;
}

export async function requestFundingOrder(
  c: RequestDbContext,
  access: Pick<TenantAccess, 'tenantId' | 'userId'>,
  { requested, byoConfigured, source }: RequestFundingOrderInput,
): Promise<FundingOrder> {
  const cloudOrder = requested == null
    ? (await readPersonBrainPreferences(c, access, source, 'readCloudOrderPreference'))?.cloudOrder
    : undefined;
  return resolveFundingOrder({
    ...(requested ? { requested } : {}),
    ...(cloudOrder ? { preference: cloudOrder } : {}),
    byoConfigured,
  });
}

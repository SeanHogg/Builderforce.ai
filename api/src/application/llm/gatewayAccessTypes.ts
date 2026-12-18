import type { TenantPlanSnapshot } from '../tenant/tenantPlanSnapshot';
import type { TenantRole } from '../../domain/shared/types';
import type { ApiKeyPolicy } from '../apiWallet/apiKeyPolicy';

/**
 * Typed error thrown by `requireTenantAccess` so callers can return the right
 * HTTP status + code without each catch site re-implementing the mapping.
 * Single source of truth for "auth-related rejection" surface.
 */
export class TenantAccessError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403,
    public readonly code: string,
    message: string,
  ) { super(message); this.name = 'TenantAccessError'; }
}

export type TenantAccess = TenantPlanSnapshot & {
  userId: string | null;
  tenantId: number;
  /** Numeric agentHost ID, set when request authenticates via agentHost API key. */
  agentHostId: number | null;
  /** Per-agentHost daily token budget (null = no per-agentHost cap). */
  agentHostTokenDailyLimit: number | null;
  /** UUID of the `bfk_*` tenant API key that authenticated, when applicable. */
  tenantApiKeyId: string | null;
  /** Endpoint scopes of the authenticating `bfk_*` key. null = unrestricted
   *  (full-tenant key) or a non-key auth path (agentHost / JWT). See migration 0070. */
  tenantApiKeyScopes: string[] | null;
  /** The policy of the authenticating key when it is an API key billed to the `api_usd` wallet
   *  (a hand-made `bfk_*` key); null/absent for every other credential. */
  apiKey?: ApiKeyPolicy | null;
  /** The caller's role in the tenant. A `bfk_*` key carries its CREATOR's membership
   *  role (it is that member's editor credential), and `userId` names the creator;
   *  `clk_*`/`bfa_*` agent-host keys are anonymous DEVELOPERs. */
  role: TenantRole;
  /** True when `users.isSuperadmin` holds LIVE for the caller — the JWT's subject, or the
   *  creator of a `bfk_*` key who is an active MEMBER of the acting workspace. A key never
   *  carries it otherwise: an admin-issued key (non-member creator) and a creator-less key are
   *  always false. AUTHORITY and model-choice entitlements (strict pin, premium selection)
   *  read this. Always false for the `clk_*`/`bfa_*` agent-host path. */
  isSuperadmin: boolean;
  /** True when the caller is exempt from plan USAGE LIMITS and their upgrade walls
   *  (`domain/tenant/usageLimitsExempt`: `users.usage_limits_exempt ?? users.isSuperadmin`,
   *  admin-set per user). Every token cap / credit / max_tokens bypass reads THIS, never
   *  `isSuperadmin`. Always false for agent-host keys and service tokens. */
  limitsExempt: boolean;
};

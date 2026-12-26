/**
 * Tenant API key (bfk_*) management — shared between the owner self-service
 * flow (`tenantApiKeyRoutes.ts`) and the superadmin mint-on-behalf flow
 * (`adminRoutes.ts`). Single source of truth for raw-key generation,
 * hashing, table layout, and origin-allowlist semantics.
 *
 * THIS MODULE IS NOW A BARREL; each responsibility lives in its own module:
 *   • `tenantApiKeyAccessPolicy` — scope vocabulary, scope predicates, origin allowlist
 *   • `tenantApiKeyRecord`       — row shape, selected columns, origin/scope (de)serialisation
 *   • `mintTenantApiKey`         — mint
 *   • `resolveTenantApiKey`      — resolve a raw key, stamp last-used
 *   • `tenantApiKeyLifecycle`    — list / update / revoke
 *   • `tenantApiKeyUsage`        — per-key usage audit trail
 */
export {
  TENANT_API_SCOPES,
  isTenantApiScope,
  scopesOfKeyRow,
  keyHasScope,
  keyIsUnrestricted,
  keyMayActAsMember,
  keyMayActInOtherWorkspace,
  originAllowed,
  type TenantApiScope,
} from './tenantApiKeyAccessPolicy';
export {
  SITE_KEY_PREFIX,
  REPLAY_KEY_CLIENT,
  type TenantApiKeyRow,
  type ApiKeyPolicyInput,
} from './tenantApiKeyRecord';
export { mintTenantApiKey, ADMIN_ISSUED_KEY_DEFAULT_NAME, TENANT_API_KEY_MINTED_EVENT, type MintTenantApiKeyInput } from './mintTenantApiKey';
export {
  resolveTenantApiKey,
  touchTenantApiKey,
  KEY_LAST_USED_THROTTLE_MS,
  keyTouchCacheKey,
  type ResolvedTenantApiKey,
} from './resolveTenantApiKey';
export {
  listTenantApiKeys,
  updateTenantApiKey,
  revokeTenantApiKey,
  revokeTenantApiKeyByRawKey,
  type UpdateTenantApiKeyInput,
} from './tenantApiKeyLifecycle';
export {
  queryTenantApiKeyUsage,
  type TenantApiKeyUsageRow,
  type TenantApiKeyUsageResult,
} from './tenantApiKeyUsage';

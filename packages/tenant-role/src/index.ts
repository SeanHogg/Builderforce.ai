/**
 * THE tenant role ladder and its gate (`roles.ts`). The API (`domain/shared/types.ts`) and the
 * web client (`lib/rbac.ts`) both consume this one definition. So do the workspace's
 * menu switches (`navigationFeatures.ts`), the other tenant setting both sides read.
 */

export { NAVIGATION_FEATURE_IDS, isNavigationFeatureId, type NavigationFeatureId } from './navigationFeatures';
export {
  hasMinRole, isTenantRole, parseTenantRole, refusedRole, ROLE_ORDER, ROLE_REQUIRED_CODE, roleRefusalFields, TenantRole,
  type RoleRefusalFields, type TenantRoleName,
} from './roles';
export { createDevicePushGate, type DevicePushPermit, type DevicePushScope, type DevicePushSession } from './devicePush';

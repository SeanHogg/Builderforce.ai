/**
 * THE tenant role ladder and its gate. The API (`domain/shared/types.ts`) and the
 * web client (`lib/rbac.ts`) both consume this one definition. So do the workspace's
 * menu switches (`navigationFeatures.ts`), the other tenant setting both sides read.
 */

export { NAVIGATION_FEATURE_IDS, isNavigationFeatureId, type NavigationFeatureId } from './navigationFeatures';

export enum TenantRole {
  OWNER       = 'owner',
  MANAGER     = 'manager',
  DEVELOPER   = 'developer',
  /**
   * Seated by a canvas share that grants EDIT on a board (operator decision
   * 2026-09-12). A contributor reads the workspace like a viewer and writes only
   * the canvases they hold a board membership on — canvas writes are
   * gated by the BOARD role (`application/creation/sessionAccess.ts`), never by a
   * tenant tier. Ranked below developer so every `>= developer` gate refuses it.
   */
  CONTRIBUTOR = 'contributor',
  VIEWER      = 'viewer',
}

/** The role's wire/database spelling — accepted wherever a literal like `'manager'`
 *  is the natural thing to write, so callers need not import the enum to name one. */
export type TenantRoleName = `${TenantRole}`;

/**
 * THE tenant role ladder — ascending, higher index = more authority. Callers ask
 * "at least X?" via {@link hasMinRole} instead of listing which roles qualify.
 *
 * Mirrors the `tenant_role` Postgres enum in `schema/kernel.ts`. Not derived from
 * it: pgEnum preserves declaration order, not authority order.
 */
export const ROLE_ORDER: readonly TenantRole[] = [
  TenantRole.VIEWER,
  TenantRole.CONTRIBUTOR,
  TenantRole.DEVELOPER,
  TenantRole.MANAGER,
  TenantRole.OWNER,
];

export function isTenantRole(value: unknown): value is TenantRole {
  return typeof value === 'string' && (ROLE_ORDER as readonly string[]).includes(value);
}

/** Parse an untyped role string into a {@link TenantRole}; anything unknown is `null` (never a default). */
export function parseTenantRole(value: unknown): TenantRole | null {
  return isTenantRole(value) ? value : null;
}

/**
 * Does `actual` meet or exceed `required`?
 *
 * An unknown or absent role is FALSE, never a lenient default: a row carrying a
 * role this build does not know is corruption or a deploy running behind a
 * migration, and both should refuse rather than admit.
 */
export function hasMinRole(actual: string | null | undefined, required: TenantRole | TenantRoleName): boolean {
  const have = ROLE_ORDER.indexOf(actual as TenantRole);
  return have >= 0 && have >= ROLE_ORDER.indexOf(required as TenantRole);
}

/**
 * The machine-readable code a tenant-role refusal (HTTP 403) answers with, beside its English
 * `error`. A client recognises THIS, never the prose and never a bare 403: other 403s (a foreign
 * project, a governance refusal, an emulation guard) say something else and keep their own words.
 */
export const ROLE_REQUIRED_CODE = 'role_required';

/** The body fields a role refusal carries: the code, and the role the action needs. */
export interface RoleRefusalFields {
  code: typeof ROLE_REQUIRED_CODE;
  details: { requiredRole: TenantRoleName };
}

/** What the API adds to a 403 that refuses `requiredRole` (`requireRole`, the project write gate). */
export function roleRefusalFields(requiredRole: TenantRole | TenantRoleName): RoleRefusalFields {
  return { code: ROLE_REQUIRED_CODE, details: { requiredRole: requiredRole as TenantRoleName } };
}

/** The role an answer says is required, or null when it is not a role refusal (any other 403 included). */
export function refusedRole(status: unknown, code: unknown, details: unknown): TenantRole | null {
  if (status !== 403 || code !== ROLE_REQUIRED_CODE) return null;
  return parseTenantRole((details as { requiredRole?: unknown } | null | undefined)?.requiredRole);
}

export { createDevicePushGate, type DevicePushPermit, type DevicePushScope, type DevicePushSession } from './devicePush';

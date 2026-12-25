/**
 * THE tenant-role refusal — the one place the API words "Requires at least '<role>' role…"
 * and attaches the machine-readable `code: 'role_required'` + `details.requiredRole` that
 * every client (web apiClient, VSIX transport, model-studio) maps to its localized message.
 *
 * Two shapes, one wording:
 *   - {@link roleRefusalBody} — the JSON body, for code that answers a result object
 *     (`decideApproval`) or `c.json(...)` directly.
 *   - {@link roleRefusal} — a thrown {@link ForbiddenError} carrying the same fields, which
 *     `errorResponseBody` passes through to the 403 (`requireRole`, the import/export gates).
 */
import { roleRefusalFields, hasMinRole, type RoleRefusalFields, type TenantRole, type TenantRoleName } from '@builderforce/tenant-role';
import { ForbiddenError } from './errors';

/** Who was refused (`caller`: their role, rendered as-is) or what they tried (`action`: "raise an approval request"). */
export type RoleRefusalContext = { caller: unknown } | { action: string };

/** The 403 body of a tenant-role refusal: the English `error` beside the code and the required role. */
export type RoleRefusalBody = { error: string } & RoleRefusalFields;

export function roleRefusalBody(minimum: TenantRole | TenantRoleName, context: RoleRefusalContext): RoleRefusalBody {
  const tail = 'action' in context ? ` to ${context.action}` : `, caller has '${String(context.caller)}'`;
  return { error: `Requires at least '${minimum}' role${tail}`, ...roleRefusalFields(minimum) };
}

/**
 * The body the kanban/board `isManager` gates answer. Its sentence predates the shared wording and
 * clients (web builderforceApi, brain-embedded staffing, the VSIX relay) still match on it, so it
 * stays — with the role code beside it, like every other role refusal.
 */
export const MANAGER_ROLE_REQUIRED: Readonly<RoleRefusalBody> = Object.freeze({
  error: 'manager role required',
  ...roleRefusalFields('manager'),
});

/** A thrown tenant-role refusal: a 403 whose body carries the code and the required role. */
export function roleRefusal(minimum: TenantRole | TenantRoleName, context: RoleRefusalContext): ForbiddenError & RoleRefusalFields {
  return withRoleRefusal(new ForbiddenError(roleRefusalBody(minimum, context).error), minimum);
}

/**
 * `error` (a domain error with its own wording — a board's approval rule, a publisher refusal)
 * marked as a tenant-role refusal of `minimum`: the same code and required role every client
 * maps, on the error the caller already throws. For a thrown error only: a route that answers its
 * own JSON body spreads `roleRefusalFields` into it (`ideRoutes` `WRITE_REFUSED`).
 */
export function withRoleRefusal<E extends Error>(error: E, minimum: TenantRole | TenantRoleName): E & RoleRefusalFields {
  return Object.assign(error, roleRefusalFields(minimum));
}

/** Throw {@link roleRefusal} unless `actual` meets `minimum` — the gate `requireRole` and every inline role check share. */
export function assertMinRole(actual: string | null | undefined, minimum: TenantRole | TenantRoleName): void {
  if (!hasMinRole(actual, minimum)) throw roleRefusal(minimum, { caller: actual });
}

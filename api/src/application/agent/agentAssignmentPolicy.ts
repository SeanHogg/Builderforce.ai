/**
 * Who may write which agent assignment — ONE rule for the REST router and the Brain/MCP
 * tools, so the two surfaces cannot drift.
 *
 * Project staffing and workspace identities (the {@link CONFIGURABLE_SCOPES}) are a
 * MANAGER+ act, as they were on the retired project-agents routes. The other routable
 * scopes keep their existing gate (any authenticated member). A ROLE-LESS caller is NOT
 * trusted: it fails closed for a configurable scope, as `builtinToolAuthority` does.
 */
import { TenantRole, hasMinRole } from '../../domain/shared/types';
import { roleRefusal } from '../../domain/shared/roleRefusal';
import { CONFIGURABLE_SCOPES, type AssignmentScope } from './agentAssignmentModel';

export function scopeRequiresManager(scope: AssignmentScope): boolean {
  return CONFIGURABLE_SCOPES.includes(scope);
}

/** True when a caller holding `role` may write an assignment in `scope`. */
export function mayWriteAssignmentScope(role: TenantRole | undefined, scope: AssignmentScope): boolean {
  if (!scopeRequiresManager(scope)) return true;
  if (role === undefined) return false;
  return hasMinRole(role, TenantRole.MANAGER);
}

/**
 * Throw THE shared Manager role refusal (403, `code: 'role_required'`, `requiredRole: 'manager'`)
 * unless `role` may write `scope` — the one gate the REST router and the Brain/MCP tools call.
 * A tool caller reads the refusal's sentence (it names the required and the held role).
 */
export function assertAssignmentWrite(role: TenantRole | undefined, scope: AssignmentScope): void {
  if (!mayWriteAssignmentScope(role, scope)) throw roleRefusal(TenantRole.MANAGER, { caller: role });
}

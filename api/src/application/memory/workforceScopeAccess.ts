/**
 * May this caller keep agent memory under this workforce scope, for this intent? (WC-G021)
 *
 * A workforce's agent memory is qualified by the PLATFORM project or creation session it runs for. Memory is RECALLED by
 * unattended runs that act on it with pre-approved grants, so planting or wiping a fact is as sensitive as running the
 * agents: the intent decides the bar, by the existing role tables (no role logic of its own).
 *
 * - `read` (recall, list): a project of the caller's tenant for any tenant role (`projectInTenantCached`); a creation
 *   session on which the caller holds any board role, a viewer included (`requireSessionRole`, `viewer`).
 * - `write` (remember, forget): a project of the caller's tenant for a tenant role >= developer (the bar every project and
 *   run gate uses; the codebase has no per-project role, and a contributor — seated by a canvas share — ranks below it);
 *   a creation session on which the caller is at least a `runner` (`SESSION_ROLE_RANK`), read fresh so a demotion applies at once.
 * A scope that is neither is refused, so an id cannot be used to reach another tenant's memory or to probe it.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { TenantRole, hasMinRole } from '../../domain/shared/types';
import { projectInTenantCached } from '../project/projectOwnership';
import { requireSessionRole, type SessionRole } from '../creation/sessionAccess';

const PROJECT_ID = /^[1-9]\d{0,9}$/;

export type WorkforceMemoryIntent = 'read' | 'write';

/** The caller: the authenticated tenant, user and tenant role. */
export interface WorkforceCaller {
  tenantId: number;
  userId: string;
  role: string | null | undefined;
}

export type WorkforceScopeAccess = (env: Env, caller: WorkforceCaller, scope: string, intent: WorkforceMemoryIntent) => Promise<boolean>;

const SESSION_MINIMUM: Record<WorkforceMemoryIntent, SessionRole> = { read: 'viewer', write: 'runner' };
const PROJECT_MINIMUM: Record<WorkforceMemoryIntent, TenantRole> = { read: TenantRole.VIEWER, write: TenantRole.DEVELOPER };

export function workforceScopeAccess(db: Db): WorkforceScopeAccess {
  return async (env, caller, scope, intent) => {
    if (PROJECT_ID.test(scope)) {
      if (!hasMinRole(caller.role, PROJECT_MINIMUM[intent])) return false;
      return projectInTenantCached(env, db, caller.tenantId, Number(scope));
    }
    return (await requireSessionRole(db, scope, caller.tenantId, caller.userId, SESSION_MINIMUM[intent], env)) !== null;
  };
}

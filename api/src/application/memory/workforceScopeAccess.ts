/**
 * May this caller keep agent memory under this workspace scope? (WC-G021)
 *
 * A workforce's agent memory is qualified by the PLATFORM project or creation session it runs for. Both are looked up with
 * the existing access checks (never a table of their own): a numeric scope is a project that must belong to the caller's
 * tenant (`projectInTenantCached`); anything else is a creation session the caller holds a role on (`resolveSessionAccess`,
 * served from its cache when `env` is given). A scope that is neither is refused, so an id cannot be used to reach another
 * tenant's memory or to probe it.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { projectInTenantCached } from '../project/projectOwnership';
import { resolveSessionAccess } from '../creation/sessionAccess';

const PROJECT_ID = /^[1-9]\d{0,9}$/;

export type WorkforceScopeAccess = (env: Env, tenantId: number, userId: string, scope: string) => Promise<boolean>;

export function workforceScopeAccess(db: Db): WorkforceScopeAccess {
  return async (env, tenantId, userId, scope) => {
    if (PROJECT_ID.test(scope)) return projectInTenantCached(env, db, tenantId, Number(scope));
    return (await resolveSessionAccess(db, scope, tenantId, userId, env)) !== null;
  };
}

/**
 * The project in a route's path, resolved for the caller's tenant — the ONE check
 * every `/api/projects/:projectId/…` router runs before touching a project.
 *
 * A miss is reported as 404 rather than 403 by the routes: the existence of another
 * tenant's project is itself information.
 */

import { findProjectForTenant } from '../../application/backend';
import type { DbHandle as Db } from '../../application/shared/dbHandle';

export const assertProject = (db: Db, tenantId: number, raw: string) =>
  findProjectForTenant(db, tenantId, Number(raw));

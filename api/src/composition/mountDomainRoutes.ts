/**
 * Route group: the `/api/:domain/*` catch-all router. It is intentionally LAST among `/api` mounts.
 * It owns dynamic paths and installs blanket auth for them; mounting it earlier makes that
 * middleware intercept unrelated routes registered below it (including the public knowledge
 * marketplace and marketplace stats feeds) before their own handlers can run.
 */
import type { RouteMountContext } from './appServices';
import { createDomainRoutes } from '../presentation/routes/domainRoutes';
import { createDomainService } from '../application/kernel/DomainService';
import { createTeamRosterService } from '../application/kernel/TeamRoster';
import { createEntityService } from '../application/domains/EntityService';

export function mountDomainRoutes({ app, db, env }: RouteMountContext): void {
  app.route('/api', createDomainRoutes(createDomainService(db, env), createEntityService(db, env), createTeamRosterService(db, env)));
}

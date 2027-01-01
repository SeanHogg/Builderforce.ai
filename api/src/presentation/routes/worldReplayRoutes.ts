/**
 * The replay of real activity as Agent World events (docs/specs/agent-world-systems.md §9.5), read-only:
 *
 *   GET /api/projects/:projectId/world-replay?from&to[&cursor][&limit]
 *   GET /api/creation-sessions/:id/world-replay?from&to[&cursor][&limit]
 *
 * `from` and `to` are ms since the epoch, at most 31 days apart; `cursor` is the last page's. The answer is a
 * `WorldReplayPage` (`@builderforce/agent-world`). A target that does not exist and one the caller may not read are the
 * same 404. Everything else — access, order, limits, caching — is the use case's (`readWorldReplay.ts`).
 */
import { Hono, type Context } from 'hono';
import type { DbHandle } from '../../application/shared/dbHandle';
import type { ReplayTarget } from '../../application/worldReplay/replayModel';
import { readWorldReplay } from '../../application/worldReplay/readWorldReplay';
import { positiveIntParam } from '../../domain/shared/boundedInt';
import type { Env, HonoEnv } from '../../env';
import { failResponse } from '../middleware/errorResponse';
import { tenantDoor, type FrontDoor } from '../middleware/frontDoor';
import { scope } from './requestScope';

const NOT_FOUND = { error: 'replay not found' } as const;

async function answer(c: Context<HonoEnv>, db: DbHandle, target: ReplayTarget): Promise<Response> {
  const viewer = { ...scope(c), userId: c.get('userId') as string, role: c.get('role') as string };
  const { from, to, cursor, limit } = c.req.query();
  try {
    const page = await readWorldReplay(c.env as Env, db, viewer, target, { from, to, cursor, limit });
    return page ? c.json(page) : c.json(NOT_FOUND, 404);
  } catch (error) {
    return failResponse(c, error, { source: 'presentation/routes/worldReplayRoutes.ts', operation: 'world-replay' });
  }
}

/** Mounted at `/api/projects`. */
export function createProjectWorldReplayRoutes(db: DbHandle, door: FrontDoor = tenantDoor): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  // Scoped to this path: a catch-all `use('*')` would gate every router sharing the mount.
  router.use('/:projectId/world-replay', door.auth);
  router.get('/:projectId/world-replay', async (c) => {
    const projectId = positiveIntParam(c.req.param('projectId'));
    return projectId === undefined ? c.json(NOT_FOUND, 404) : answer(c, db, { kind: 'project', projectId });
  });
  return router;
}

/** Mounted at `/api/creation-sessions`, ahead of the board router's `/:id` catch-alls. */
export function createSessionWorldReplayRoutes(db: DbHandle, door: FrontDoor = tenantDoor): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('/:id/world-replay', door.auth);
  router.get('/:id/world-replay', (c) => answer(c, db, { kind: 'session', sessionId: c.req.param('id') }));
  return router;
}

/**
 * The World's ground over HTTP. Mounted by `creationSessionRoutes.ts` ahead of its `/:id` routes:
 *
 *   GET   /api/creation-sessions/world              the caller's sessions as areas, and the ground others stand on
 *   PATCH /api/creation-sessions/:id/world-area     { area: SessionArea | null }   [editor]   null: never placed again
 *     409 says what is in the way: `session_area_overlap` (another session), `session_area_ground` (water, the edge, or what always
 *     stands there). With `carried: true` the area came along with a draft: a session that has no place yet gets the nearest free
 *     ground, and the answer is where it stands.
 *
 * Every read, write and rule is the use case's (`application/creation/worldSessions.ts`).
 */
import type { Hono, MiddlewareHandler } from 'hono';
import { SESSION_GROUND_FULL, readSessionArea, type AreaGroundRefusal, type SessionArea } from '@builderforce/creation-canvas-contract';
import type { HonoEnv } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { worldSessionsFor } from '../../../application/creation/worldSessions';
import { worldSessionsChanged } from '../../../application/creation/worldSessionsVersion';
import { parseBody, z } from '../requestBody';
import { optionalExecutionCtx, scope } from '../requestScope';
import { SESSION_NOT_EDITABLE, requireRouteSession } from '../sessionRouteAccess';

const WorldAreaBody = z.object({
  area: z.custom<SessionArea | null>(
    (value) => value === null || readSessionArea(value) !== null,
    'area must be a place on the ground ({ x, y, w, h, hue }), { off: true } or null',
  ),
  carried: z.boolean().optional(),
});

const NOT_OPEN: Readonly<Record<AreaGroundRefusal['reason'], string>> = {
  water: 'There is water there', edge: 'The World ends there', site: 'Something always stands there',
};

/** The router's requests that add, rename, archive or remove a session: each changes what a World lists. */
const LIST_WRITES: ReadonlyArray<readonly [method: 'POST' | 'PATCH' | 'DELETE', path: string]> = [
  ['POST', '/'],
  ['POST', '/claim'],
  ['PATCH', '/:id'],
  ['DELETE', '/:id'],
  ['POST', '/:id/duplicate'],
  ['POST', '/:id/merge'],
  ['POST', '/:id/branches'],
  ['POST', '/projects/:projectId/open'],
  ['POST', '/ide-projects/:ideProjectId/open'],
  ['POST', '/resources/:resourceType/:resourceId/open'],
];

const listChanged: MiddlewareHandler<HonoEnv> = async (c, next) => {
  await next();
  if (c.res.status >= 400) return;
  const bumped = worldSessionsChanged(c.env, c.get('tenantId'));
  const ctx = optionalExecutionCtx(c);
  if (ctx) ctx.waitUntil(bumped);
  else await bumped;
};

export function mountWorldSessionRoutes(router: Hono<HonoEnv>, { db }: { db: Db }): void {
  for (const [method, path] of LIST_WRITES) router.on(method, path, listChanged);

  router.get('/world', async (c) => {
    const { tenantId, segmentId } = scope(c);
    return c.json(await worldSessionsFor(db, c.env).list({ tenantId, segmentId: segmentId ?? null }, c.get('userId') as string));
  });

  router.patch('/:id/world-area', async (c) => {
    const access = await requireRouteSession(db, c, 'editor');
    // Only an active session stands on the ground.
    if (!access || access.session.status !== 'active') return c.json(SESSION_NOT_EDITABLE, 404);
    const body = await parseBody(c, WorldAreaBody);
    const worldArea = readSessionArea(body.area);
    const { id, tenantId, segmentId } = access.session;
    const result = await worldSessionsFor(db, c.env).place({ tenantId, segmentId }, {
      sessionId: id, userId: c.get('userId') as string, area: worldArea, ...(body.carried && { carried: true }),
    });
    switch (result.kind) {
      case 'placed': return c.json({ id, worldArea: result.area ?? worldArea });
      case 'missing': return c.json(SESSION_NOT_EDITABLE, 404);
      case 'overlap':
        return c.json({ error: 'Another session already stands there', code: 'session_area_overlap', details: { blocking: result.blocking } }, 409);
      case 'notOpen':
        return c.json({ error: NOT_OPEN[result.why.reason], code: 'session_area_ground', details: result.why satisfies AreaGroundRefusal }, 409);
      case 'full':
        return c.json({ error: 'There is no free ground of this size', code: SESSION_GROUND_FULL }, 409);
    }
  });
}

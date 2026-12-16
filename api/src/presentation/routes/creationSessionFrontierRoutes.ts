/**
 * A board's arc stage, reported by a device that holds it:
 *
 *   PUT /api/creation-sessions/:id/frontier   { frontier }   [editor]
 *
 * The ONE door the frontier is written through (`boardFrontier.ts`): the client computes it
 * (`boardFrontier(nodes)`) and sends it when it moves. Display-only, last writer wins: it sets
 * `preview.frontier` in place and nothing else — no revision or version bump, no change, event or
 * sync record — so it can never clobber a rename or conflict with one. A deleted board is refused.
 * Access is checked BEFORE the body is read, through the shared `/:id` preamble (`requireRouteSession`,
 * `sessionRouteAccess.ts`): a board the caller cannot edit is the siblings' 404, so an id cannot be probed.
 * Mounted ahead of the broad canvas router so its `/:id` catch-alls cannot shadow it.
 */
import { Hono } from 'hono';
import { isArcStage, type ArcStage } from '@builderforce/workload';
import { authMiddleware } from '../middleware/authMiddleware';
import { failResponse } from '../middleware/errorResponse';
import { parseBody, z } from './requestBody';
import type { Db } from '../../infrastructure/database/connection';
import type { HonoEnv } from '../../env';
import { RequestValidationError } from '../../domain/shared/errors';
import { requireRouteSession, SESSION_NOT_EDITABLE } from './sessionRouteAccess';
import { writeBoardFrontier } from '../../application/creation/boardFrontier';

const FrontierBody = z.object({
  frontier: z.custom<ArcStage>(isArcStage, 'frontier must be an arc stage'),
});

export function createCreationSessionFrontierRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.put('/:id/frontier', async (c) => {
    const access = await requireRouteSession(db, c, 'editor');
    if (!access || access.session.status === 'deleted') return c.json(SESSION_NOT_EDITABLE, 404);
    // Answered here, not left to the app's global handler: a body that is not JSON, or whose frontier is not an arc stage,
    // is the caller's error (400) wherever this router is mounted.
    let frontier: ArcStage;
    try {
      ({ frontier } = await parseBody(c, FrontierBody));
    } catch (error) {
      if (error instanceof RequestValidationError) {
        return failResponse(c, error, { source: 'presentation/routes/creationSessionFrontierRoutes.ts', operation: 'board-frontier' });
      }
      throw error;
    }
    const written = await writeBoardFrontier(db, { id: access.session.id, tenantId: access.session.tenantId }, frontier);
    return written ? c.json({ frontier }) : c.json(SESSION_NOT_EDITABLE, 404);
  });

  return router;
}

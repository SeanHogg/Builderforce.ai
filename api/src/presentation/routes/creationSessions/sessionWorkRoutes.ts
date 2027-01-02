/**
 * What a person does to a whole session, over HTTP. Mounted by `creationSessionRoutes.ts`:
 *
 *   GET    /api/creation-sessions/:id/contents   what is in it, and the stamp a merge sends back   [viewer]
 *   POST   /api/creation-sessions/:id/merge      { sourceSessionId, keepNameOf?, area?, shift?, stamps? }   [editor of both]
 *   POST   /api/creation-sessions/:id/unmerge    { mergeId }   [editor of both]
 *   DELETE /api/creation-sessions/:id            [owner]
 *   POST   /api/creation-sessions/:id/restore    a deleted one   [owner]
 *
 * A session that comes back stands where it stood, or on the nearest free ground. The answer says where: `worldArea`, and for the one an
 * unmerge brings back `mergedWorldArea`.
 *
 * Every read, write and rule is the use case's (`application/creation/sessionWork.ts`).
 */
import type { Context, Hono } from 'hono';
import { isPlacedArea, readSessionArea, type PlacedSessionArea, type SessionContents, type SessionMergeResponse } from '@builderforce/creation-canvas-contract';
import type { Env, HonoEnv } from '../../../env';
import { SESSION_ROLE_RANK, type SessionRole } from '../../../application/creation/sessionAccess';
import { SessionWork, type Asker, type NotDone, type WorkedSession } from '../../../application/creation/sessionWork';
import { bumpPublicCanvasVersion } from '../../../infrastructure/cache/readThroughCache';
import type { Db } from '../../../infrastructure/database/connection';
import { broadcastRoom, creationSessionRoomName } from '../../../infrastructure/relay/broadcastRoom';
import { parseBody, z } from '../requestBody';
import { optionalExecutionCtx } from '../requestScope';
import { SESSION_NOT_EDITABLE, requireRouteSession } from '../sessionRouteAccess';

/** How far one board may be moved on another, px: well past the widest ground of two sessions. */
const SHIFT_MAX = 100_000;
const shift = z.number().min(-SHIFT_MAX).max(SHIFT_MAX);

const MergeBody = z.object({
  sourceSessionId: z.uuid('A different source session is required').toLowerCase(),
  keepNameOf: z.uuid().toLowerCase().optional(),
  area: z.custom<PlacedSessionArea>((value) => isPlacedArea(readSessionArea(value)), 'area must be a place on the ground ({ x, y, w, h, hue })').optional(),
  shift: z.object({ x: shift, y: shift }).optional(),
  stamps: z.object({ target: z.string(), source: z.string() }).optional(),
});
const UnmergeBody = z.object({ mergeId: z.uuid() });

const WHY_NOT: Record<Extract<NotDone, { kind: 'refused' }>['refusal'], string> = {
  session_running: 'An agent works in this session. Stop the run first',
  session_changed: 'The session has changed since it was read',
  session_area_overlap: 'Another session already stands there',
  session_too_large: 'The two sessions together are larger than one session may be',
  session_not_active: 'Only an active session can be merged',
};

function notDone(c: Context<HonoEnv>, result: NotDone): Response {
  switch (result.kind) {
    case 'missing': return c.json(SESSION_NOT_EDITABLE, 404);
    case 'invalid': return c.json({ error: result.message }, 400);
    case 'refused': return c.json({
      error: WHY_NOT[result.refusal], code: result.refusal,
      details: { ...(result.sessionId && { sessionId: result.sessionId }), ...(result.blocking !== undefined && { blocking: result.blocking }) },
    }, 409);
  }
}

export function mountSessionWorkRoutes(router: Hono<HonoEnv>, { db }: { db: Db }): void {
  const work = (c: Context<HonoEnv>) => new SessionWork(db, c.env);
  const askerOf = (c: Context<HonoEnv>): Asker => ({ tenantId: c.get('tenantId') as number, userId: c.get('userId') as string });

  /** Everyone who has the board open reads it again, and what lists boards for others is out of date. */
  const boardChanged = async (c: Context<HonoEnv>, { id, tenantId, revision }: WorkedSession) => {
    const told = Promise.all([
      broadcastRoom(c.env?.SESSION_ROOM, creationSessionRoomName(tenantId, id), JSON.stringify({ type: 'canvas.changed', revision })),
      bumpPublicCanvasVersion(c.env as Env, tenantId),
    ]);
    const ctx = optionalExecutionCtx(c);
    if (ctx) ctx.waitUntil(told);
    else await told;
  };

  router.get('/:id/contents', async (c) => {
    const access = await requireRouteSession(db, c, 'viewer');
    if (!access) return c.json(SESSION_NOT_EDITABLE, 404);
    const contents = await work(c).contents({ tenantId: access.session.tenantId, id: access.session.id });
    if (!contents) return c.json(SESSION_NOT_EDITABLE, 404);
    const rank = SESSION_ROLE_RANK[access.role as SessionRole];
    return c.json({ ...contents, canEdit: rank >= SESSION_ROLE_RANK.editor, canDelete: rank >= SESSION_ROLE_RANK.owner } satisfies SessionContents);
  });

  router.post('/:id/merge', async (c) => {
    const access = await requireRouteSession(db, c, 'editor');
    if (!access) return c.json(SESSION_NOT_EDITABLE, 404);
    const { area, ...request } = await parseBody(c, MergeBody);
    const { id } = access.session;
    if (request.sourceSessionId === id) return c.json({ error: 'A different source session is required' }, 400);
    const place = readSessionArea(area);
    const result = await work(c).merge(askerOf(c), id, { ...request, ...(isPlacedArea(place) && { area: place }) });
    if (result.kind !== 'merged') return notDone(c, result);
    await boardChanged(c, result.session);
    const { title, revision } = result.session;
    return c.json({ session: { id, title, revision }, mergedSessionId: request.sourceSessionId, mergeId: result.mergeId } satisfies SessionMergeResponse);
  });

  router.post('/:id/unmerge', async (c) => {
    const access = await requireRouteSession(db, c, 'editor');
    if (!access) return c.json(SESSION_NOT_EDITABLE, 404);
    const { mergeId } = await parseBody(c, UnmergeBody);
    const result = await work(c).unmerge(askerOf(c), access.session.id, mergeId);
    if (result.kind !== 'unmerged') return notDone(c, result);
    await boardChanged(c, result.session);
    const { id, title, revision } = result.session;
    return c.json({ session: { id, title, revision }, mergedSessionId: result.sourceSessionId, worldArea: result.worldArea, mergedWorldArea: result.sourceArea });
  });

  router.delete('/:id', async (c) => {
    const access = await requireRouteSession(db, c, 'owner');
    if (!access) return c.json({ error: 'Session not found or not removable' }, 404);
    const result = await work(c).remove(askerOf(c), access.session.id);
    if (result.kind !== 'deleted') return notDone(c, result as NotDone);
    await boardChanged(c, result.session);
    return c.json({ session: { id: result.session.id, status: 'deleted' }, recoverable: true });
  });

  router.post('/:id/restore', async (c) => {
    const access = await requireRouteSession(db, c, 'owner');
    if (!access) return c.json(SESSION_NOT_EDITABLE, 404);
    const result = await work(c).restore(askerOf(c), access.session.id);
    if (result.kind !== 'restored') return notDone(c, result as NotDone);
    await boardChanged(c, result.session);
    return c.json({ session: { id: result.session.id, title: result.session.title, revision: result.session.revision }, worldArea: result.worldArea });
  });
}

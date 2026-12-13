/**
 * Append several messages to a board's timeline in ONE request:
 *
 *   POST /api/creation-sessions/:id/timeline/batch   { messages: [{ clientMessageId, role, body, metadata }] }   [editor]
 *
 * The batch form of `POST /:id/timeline` (`creationSessionRoutes.ts`) — the same auth (an editor of the board), the same
 * reading of a message (`readTimelineMessage`), the same metadata allow-list (`sanitizeTimelineMetadata`) and the same
 * append (`appendTimelineMessage`, idempotent on `clientMessageId`) — for a writer that has many to say at once: the
 * session container's workforce flushes its chat every few seconds (`api/session-container/chatPublisher.mjs`). One room
 * broadcast announces the whole batch. Mounted ahead of the broad canvas router so its `/:id` catch-alls cannot shadow it.
 */
import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import { failResponse } from '../middleware/errorResponse';
import { parseBody, z } from './requestBody';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { RequestValidationError } from '../../domain/shared/errors';
import { requireSessionRole } from '../../application/creation/sessionAccess';
import { timelineAuthorName } from '../../application/creation/timelineAuthor';
import { readTimelineMessage, sanitizeTimelineMetadata } from '../../application/creation/timelineMetadata';
import { TIMELINE_BATCH_MAX } from '../../application/creation/timelineWriter';
import { appendTimelineBatchAndAnnounce } from '../../application/creation/timelineBatchAnnounce';
import { CREATION_UUID_RE } from '../../application/creation/creationGraphWriter';

const BatchBody = z.object({
  messages: z.array(z.object({
    clientMessageId: z.string().optional(),
    role: z.enum(['user', 'assistant', 'system']).optional(),
    body: z.string().optional(),
    metadata: z.unknown().optional(),
  })).min(1).max(TIMELINE_BATCH_MAX),
});

export function createCreationSessionTimelineBatchRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.post('/:id/timeline/batch', async (c) => {
    const sessionId = c.req.param('id') ?? '';
    if (!CREATION_UUID_RE.test(sessionId)) return c.json({ error: 'Session not found or prompting is not allowed' }, 404);
    const userId = c.get('userId') as string;
    const access = await requireSessionRole(db, sessionId, c.get('tenantId') as number, userId, 'editor', c.env as Env);
    if (!access) return c.json({ error: 'Session not found or prompting is not allowed' }, 404);
    // Answered here, not left to the app's global handler: a batch over the cap, empty, or not JSON is the writer's error
    // whole (400), and this router must say so wherever it is mounted.
    let input: z.infer<typeof BatchBody>;
    try {
      input = await parseBody(c, BatchBody);
    } catch (error) {
      if (error instanceof RequestValidationError) {
        return failResponse(c, error, { source: 'presentation/routes/creationSessionTimelineBatchRoutes.ts', operation: 'timeline-batch' });
      }
      throw error;
    }
    const name = input.messages.some((message) => message.role === undefined || message.role === 'user')
      ? await timelineAuthorName(db, userId)
      : undefined;
    const rows = input.messages.flatMap((message) => {
      const read = readTimelineMessage(message);
      if (!read) return [];
      return [{
        sessionId: access.session.id, tenantId: access.session.tenantId, ...read,
        metadata: sanitizeTimelineMetadata(message.metadata, read.role, { userId, name }), createdBy: userId,
      }];
    });
    // A batch with a message that has no id or body is refused whole, so a writer never believes a row landed that did not.
    if (rows.length !== input.messages.length) return c.json({ error: 'every message needs a clientMessageId and a body' }, 400);
    const result = await appendTimelineBatchAndAnnounce(
      db,
      { tenantId: access.session.tenantId, sessionId: access.session.id, room: c.env?.SESSION_ROOM },
      rows,
      (work) => c.executionCtx.waitUntil(work),
    );
    return c.json({ lastId: result.lastId, appended: result.inserted, messages: result.messages }, result.inserted > 0 ? 201 : 200);
  });

  return router;
}

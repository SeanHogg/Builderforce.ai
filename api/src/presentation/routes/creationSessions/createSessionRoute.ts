/**
 * `POST /api/creation-sessions` — create a board. Mounted by `creationSessionRoutes.ts` at the same path and place. The route only
 * parses the body, reads the caller's tenant and user, calls the use case (`application/creation/createCreationSession.ts`, where
 * every read and write is) and maps its outcome to HTTP: 201 created, 200 replayed, 400 not a room, 402 over quota, 404 projects.
 */
import type { Context, Hono } from 'hono';
import { parseOptionalBody, z } from '../requestBody';
import { scope } from '../requestScope';
import type { Db } from '../../../infrastructure/database/connection';
import type { HonoEnv } from '../../../env';
import { creationSessionQuotaError, type CreationSessionQuota } from '../../../domain/tenant/creationSessionQuota';
import { createCreationSession } from '../../../application/creation/createCreationSession';
import { cleanTitle } from './creationSessionTitle';

const CreateSessionBody = z.object({
  title: z.string().optional(),
  slidesMarkdown: z.string().trim().min(1).max(100_000).optional(),
  description: z.string().optional(),
  initialPrompt: z.string().optional(),
  projectIds: z.array(z.number()).optional(),
  /** A `.room.json` to seed the board with, as ONE room card (`roomDesignSeed.ts`); read by the contract's reader, nothing else. */
  roomDesign: z.unknown().optional(),
});

export interface CreateSessionRouteDeps {
  db: Db;
  /** The tenant's creation-session quota — the router's plan reader, shared with the claim route. */
  sessionQuota(c: Context<HonoEnv>, tenantId: number): Promise<CreationSessionQuota>;
}

export function mountCreateSessionRoute(router: Hono<HonoEnv>, { db, sessionQuota }: CreateSessionRouteDeps): void {
  router.post('/', async (c) => {
    const { tenantId, segmentId } = scope(c);
    const userId = c.get('userId') as string;
    const body = await parseOptionalBody(c, CreateSessionBody);
    const initialPrompt = typeof body.initialPrompt === 'string' ? body.initialPrompt.trim().slice(0, 20_000) : '';
    const publicCanvas = { env: c.env, waitUntil: (task: Promise<unknown>) => c.executionCtx.waitUntil(task) };
    const result = await createCreationSession({ db, quota: () => sessionQuota(c, tenantId), publicCanvas }, {
      tenantId, segmentId, userId,
      title: cleanTitle(body.title, initialPrompt ? initialPrompt.slice(0, 80) : 'Untitled session'),
      ...(body.slidesMarkdown && { slidesMarkdown: body.slidesMarkdown }),
      requestedTitle: body.title,
      description: body.description,
      initialPrompt,
      projectIds: body.projectIds,
      ...(body.roomDesign !== undefined && { roomDesign: body.roomDesign }),
      requestKey: c.req.header('Idempotency-Key')?.trim().slice(0, 128) || '',
    });
    switch (result.kind) {
      case 'replayed': return c.json({ session: result.session, replayed: true, ...(result.roomObjectId && { roomObjectId: result.roomObjectId }) });
      case 'quota': return c.json(creationSessionQuotaError(result.quota), 402);
      case 'projects-missing': return c.json({ error: 'One or more projects were not found' }, 404);
      case 'invalid-room': return c.json({ error: 'roomDesign must be a room design object' }, 400);
      case 'created':
        return c.json({ session: result.session, ...(result.roomObjectId && { roomObjectId: result.roomObjectId }) }, 201);
    }
  });
}

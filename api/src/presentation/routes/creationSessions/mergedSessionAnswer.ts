/** What an old link to a session that was merged into another is answered: the one it went to, for who may open that one (`mergedSession.ts`). */
import type { Context } from 'hono';
import { SESSION_MERGED } from '@builderforce/creation-canvas-contract';
import type { HonoEnv } from '../../../env';
import { mergedSessionOf } from '../../../application/creation/mergedSession';
import type { SessionAccess } from '../../../application/creation/sessionAccess';
import { isUuid } from '../../../domain/shared/uuid';
import type { Db } from '../../../infrastructure/database/connection';

/** The answer for a session that is not there and for one that is not the person's to see. */
export const SESSION_NOT_FOUND = { error: 'Session not found' } as const;

/** Null: it is a session like any other, or none. An active one the person may open was not merged away, so nothing is read for it. */
export async function mergedSessionAnswer(db: Db, c: Context<HonoEnv>, access: SessionAccess | null): Promise<Response | null> {
  const id = c.req.param('id') ?? '', tenantId = c.get('tenantId') as number;
  if (access ? access.session.status !== 'archived' : !isUuid(id)) return null;
  const merged = await mergedSessionOf(db, c.env, { tenantId, userId: c.get('userId') as string }, { id, tenantId: access?.session.tenantId ?? tenantId });
  if (!merged) return null;
  return merged.id === null ? c.json(SESSION_NOT_FOUND, 404) : c.json({ ...SESSION_NOT_FOUND, code: SESSION_MERGED, details: { mergedInto: merged.id } }, 404);
}

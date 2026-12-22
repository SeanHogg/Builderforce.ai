import { and, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { replaySegments, replaySmartEvents } from '../../infrastructure/database/schema';
import { NotFoundError } from '../../domain/shared/errors';
import { isUuid, type ReplayScope } from '../../domain/replay/replayScope';
import { bumpSiteVersion } from './replayCacheKeys';

export async function deleteReplayItem(table: typeof replaySegments | typeof replaySmartEvents, env: Env, db: Db, scope: ReplayScope, id: string): Promise<void> {
  const label = table === replaySegments ? 'Segment' : 'Smart event';
  if (!isUuid(id)) throw new NotFoundError(label, id);
  const removed = await db
    .delete(table)
    .where(and(eq(table.siteId, scope.siteId), eq(table.id, id)))
    .returning({ id: table.id });
  if (removed.length === 0) throw new NotFoundError(label, id);
  await bumpSiteVersion(env, scope.siteId);
}

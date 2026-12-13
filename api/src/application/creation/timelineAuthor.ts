/**
 * The display name a human timeline message is attributed to — the ONE lookup behind `POST /:id/timeline` and
 * `POST /:id/timeline/batch`. Undefined when the user has no row or no name; callers pass it to `sanitizeTimelineMetadata`.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { users } from '../../infrastructure/database/schema';

export async function timelineAuthorName(db: Db, userId: string): Promise<string | undefined> {
  const [row] = await db.select({ name: users.displayName }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.name ?? undefined;
}

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Db } from '../../infrastructure/database/connection';
import type { HonoEnv } from '../../env';
import type { UserId } from '../../domain/shared/types';
import { authMiddleware } from '../middleware/authMiddleware';
import { getAccountBrainPreferences, setAccountBrainPreferences } from '../../application/brain/accountBrainPreferences';
import { parseOptionalBody, zJsonObject } from './requestBody';

/**
 * The most a preference save may carry: the failover list (<= 10 ids of <= 500 chars), the response
 * instructions (<= 2,000 chars) and the small scalar fields fit in well under this. A body past it is
 * refused 413 before it is parsed, so an unbounded payload costs one bounded read.
 */
export const MAX_BRAIN_PREFERENCES_BODY_BYTES = 32 * 1024;

/** Self-service user preferences within the active tenant. The kernel setting is
 * scoped by both the authenticated workspace and the authenticated user. */
export function createAccountBrainPreferenceRoutes(db: Db) {
  const router = new Hono<HonoEnv>();
  const capBody = bodyLimit({
    maxSize: MAX_BRAIN_PREFERENCES_BODY_BYTES,
    onError: (c) => c.json({ error: `Preferences are at most ${MAX_BRAIN_PREFERENCES_BODY_BYTES} bytes`, code: 'payload_too_large' }, 413),
  });
  router.get('/', authMiddleware, async (c) => {
    const preferences = await getAccountBrainPreferences(c.env, db, c.get('tenantId'), c.get('userId') as UserId);
    return c.json({ preferences });
  });
  router.put('/', authMiddleware, capBody, async (c) => {
    // `parseAccountBrainPreferences` owns the per-field rules; the route only refuses a non-object.
    const body = await parseOptionalBody(c, zJsonObject);
    const preferences = await setAccountBrainPreferences(c.env, db, c.get('tenantId'), c.get('userId') as UserId, body);
    return c.json({ preferences });
  });
  return router;
}

/**
 * Superadmin feature demand — who asked for a platform feature that is not built yet.
 *
 *   GET /feature-demand   per feature: people, workspaces, first and latest ask; plus the asks
 *
 * The first feature counted is custom domains (HOST-G016): "Use your own domain" answers
 * "coming soon" and records the ask, and this is where the operator reads the number that
 * decides when the own-account proxy gets built. Sits under `adminRoutes`, so the ONE
 * superadmin gate covers it; the read is audited because it hands the operator other
 * workspaces' member emails.
 */
import { Hono } from 'hono';
import type { Env, HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { featureDemand } from '../../application/marketing/featureInterest';
import { auditAdmin } from './adminRouteAudit';

export function createAdminFeatureDemandRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/feature-demand', async (c) => {
    const view = await featureDemand(c.env as Env, requestDb(c));
    await auditAdmin(c, 'FEATURE_DEMAND_VIEWED', { metadata: { rows: view.rows.length } });
    return c.json(view);
  });

  return router;
}

/**
 * LENS — "AI Impact": /api/insights/ai-impact
 *
 * The marketed-but-unsurfaced trio (adoption trends, multi-tool evaluation,
 * AI productivity score) as a dedicated, manager-gated lens. Reads existing
 * collectors only (llm_usage_log + run_model_outcomes — no new collection).
 *
 * Mounted at the same `/api/insights` prefix as createInsightsRoutes (Hono
 * allows multiple routers at one prefix); kept separate so the orchestrator can
 * merge it without touching insightsRoutes.ts.
 *
 * Server-gated by role (manager) and cached on a short TTL because the inputs
 * are hot-write tables — a 60s KV / 15s L1 window keeps figures fresh without
 * version-bumping the metering path.
 */

import { Hono, type Context } from 'hono';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import { scope } from './requestScope';
import { getAiImpact, getAiOverview } from '../../application/insights/aiInsightsReads';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { daysParam } from './queryParams';

export function createAiImpactRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  const handler = (load: typeof getAiImpact | typeof getAiOverview) =>
    async (c: Context<HonoEnv>) => {
      const { tenantId } = scope(c);
      const days = daysParam(c.req.query('days'), 30);
      return c.json(await load(db, c.env as Env, tenantId, days));
    };

  router.get('/ai-impact', requireRole(TenantRole.MANAGER), handler(getAiImpact));
  router.get('/ai-overview', requireRole(TenantRole.MANAGER), handler(getAiOverview));
  return router;
}

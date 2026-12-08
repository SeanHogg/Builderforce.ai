/**
 * Superadmin platform health: rollup trends, health reports, table maintenance,
 * the operational error log and the email-delivery failure ledger.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { InternalError } from '../../domain/shared/errors';
import { failResponse } from '../middleware/errorResponse';
import { parseOptionalBody } from './requestBody';
import { MaintenanceBody } from './adminRoutes.schemas';
import { adminActorId, auditAdmin } from './adminRouteAudit';
import { requestDb } from '../../application/shared/dbHandle';
import {
  adminErrorLogEntry,
  adminErrorLogPage,
  cachedPlatformRollup,
  listEmailDeliveryFailures,
  vacuumAdminTarget,
} from '../../application/admin/adminErrorsAndEmailFailures';
import { adminHealthReport, systemHealthReport } from '../../application/health/platformHealth';
import { runOperation } from '../../application/operations/runOperation';
import { isSafeRelationName } from '../../application/maintenance/tableMaintenance';
import { clampErrorLogLimit, type ErrorLogFilters } from '../../application/observability/errorLogQuery';

const SOURCE = 'presentation/routes/adminRoutesPlatformHealth.ts';

export function createAdminPlatformHealthRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // GET /platform-rollup?days= — platform-wide historical trends (user + workspace
  // growth, LLM tokens/spend, error-event volume) for the superadmin Health/Usage
  // charts. Cached on a short TTL (platform-scoped).
  router.get('/platform-rollup', async (c) => {
    const raw = Number(c.req.query('days'));
    const days = Number.isFinite(raw) && raw >= 1 && raw <= 365 ? Math.floor(raw) : 30;
    return c.json(await cachedPlatformRollup(c.env, requestDb(c), days));
  });

  // The operator's platform health: DB ping, platform counts and the raw LLM pool
  // partition — sections of THE health use case (application/health/platformHealth).
  router.get('/health', async (c) => c.json(await adminHealthReport(requestDb(c), c.env)));

  // Operational infrastructure + both Neon DBs. Table mutation counters are
  // PostgreSQL counters since the last stats reset; they make sustained growth
  // visible without retaining a second metrics table.
  router.get('/system-health', async (c) => c.json(await systemHealthReport(requestDb(c), c.env)));

  // POST /system-health/maintenance
  // { action: 'purge_expired' } runs only the existing retention policy.
  // { action: 'vacuum_analyze', target, table? } is intentionally limited to
  // normal VACUUM ANALYZE (never VACUUM FULL / arbitrary SQL).
  router.post('/system-health/maintenance', async (c) => {
    const body = await parseOptionalBody(c, MaintenanceBody);
    if (body.action === 'purge_expired') {
      const purge = await runOperation('retention', { env: c.env, db: requestDb(c), actorUserId: adminActorId(c), trigger: 'manual' });
      if (!purge.ok) return failResponse(c, new InternalError('Retention purge failed', { cause: new Error(purge.summary ?? 'unknown') }), { source: SOURCE, operation: 'purgeExpired' });
      await auditAdmin(c, 'SYSTEM_HEALTH_PURGE_EXPIRED', { metadata: { target: 'both', retentionPolicy: true } });
      return c.json({ ok: true, action: body.action });
    }
    if (body.action !== 'vacuum_analyze' || (body.target !== 'primary' && body.target !== 'transactional')) {
      return c.json({ error: 'Use purge_expired or vacuum_analyze with target primary|transactional.' }, 400);
    }
    if (body.table != null && !isSafeRelationName(body.table)) {
      return c.json({ error: 'Invalid table name.' }, 400);
    }
    try {
      await vacuumAdminTarget(c.env, requestDb(c), body.target, body.table ?? undefined);
    } catch (error) {
      return failResponse(c, new InternalError('VACUUM failed', { cause: error }), { source: SOURCE, operation: 'vacuumAnalyze' });
    }
    await auditAdmin(c, 'SYSTEM_HEALTH_VACUUM_ANALYZE', { metadata: { target: body.target, table: body.table ?? null } });
    return c.json({ ok: true, action: body.action, target: body.target, table: body.table ?? null });
  });

  // GET /errors?q&source&operation&path&handled&tenantId&sinceHours&limit&offset
  // Answer-first: the rollup says which faults are loudest, the rows are the
  // evidence. Reads the OPERATIONAL database — that is where persistCaughtError
  // writes. Shares its read model with the built-in MCP `errors.*` tools.
  router.get('/errors', async (c) => {
    const q = c.req.query();

    const filters: ErrorLogFilters = {
      q: q.q || undefined,
      source: q.source || undefined,
      operation: q.operation || undefined,
      path: q.path || undefined,
      handled: q.handled === 'true' ? true : q.handled === 'false' ? false : undefined,
      tenantId: q.tenantId ? Number(q.tenantId) : undefined,
      sinceHours: q.sinceHours ? Number(q.sinceHours) : undefined,
      limit: clampErrorLogLimit(q.limit),
      offset: q.offset ? Number(q.offset) : 0,
    };

    return c.json(await adminErrorLogPage(c.env, filters));
  });

  // GET /errors/:id — one entry with full stack + context.
  router.get('/errors/:id', async (c) => {
    const entry = await adminErrorLogEntry(c.env, Number(c.req.param('id')));
    if (!entry) return c.json({ error: 'Error log entry not found' }, 404);
    return c.json({ error: entry });
  });

  // GET /email-delivery-failures — durable provider-rejection ledger. Message
  // bodies, OTPs and API keys are never stored, so this view is diagnostic
  // without becoming a secrets store.
  router.get('/email-delivery-failures', async (c) => {
    const q = c.req.query();
    return c.json(await listEmailDeliveryFailures(requestDb(c), {
      deliveryType: q.deliveryType || undefined,
      q: q.q || undefined,
      limit: Math.min(Math.max(Number(q.limit) || 50, 1), 200),
      offset: Math.max(Number(q.offset) || 0, 0),
    }));
  });

  return router;
}

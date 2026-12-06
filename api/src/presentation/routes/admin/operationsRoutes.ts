/**
 * /api/admin/operations — the superadmin Operations API (docs/specs/zero-cost-platform.md §7.2).
 *
 *   GET   /                  overview: KV indicators + every operation with its last run
 *   GET   /margin            the 15-minute-cached margin overview
 *   PATCH /:key              { enabled } — the per-operation switch
 *   POST  /:key/run          { trigger?, confirm? } — run it now; a dispatching one needs `confirm`
 *
 * The shapes are `@builderforce/operations-contract`. This file only translates HTTP: every decision
 * lives in `application/operations/operationsAdmin.ts`, and every run goes through `runOperation`.
 */
import { Hono, type Context } from 'hono';
import type { Env, HonoEnv } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { writeAdminAudit } from '../../../infrastructure/audit/adminAudit';
import { requestDb } from '../../../application/shared/dbHandle';
import { loadMarginOverview } from '../../../application/operations/marginOverview';
import {
  buildOperationsOverview,
  runOperationAsAdmin,
  setOperationEnabled,
} from '../../../application/operations/operationsAdmin';
import { getClientIp } from '../../middleware/requestClaims';
import { superAdminMiddleware } from '../../middleware/superAdminMiddleware';
import { parseOptionalBody, z } from '../requestBody';

const EnabledBody = z.object({ enabled: z.unknown() });
const RunBody = z.object({
  trigger: z.enum(['manual', 'group']).optional(),
  confirm: z.boolean().optional(),
});

/** The request's env, database, actor and the ONE way an operations action is audited. */
function adminScope(c: Context<HonoEnv>) {
  const env = c.env as Env;
  const db: Db = requestDb(c);
  const actorId = (c.get('userId') as string | undefined) ?? null;
  return {
    env,
    db,
    actorId,
    audit: (event: string, metadata: Record<string, unknown>) =>
      writeAdminAudit(db, event, actorId, { metadata, ipAddress: getClientIp(c) }),
  };
}

export function createOperationsRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', superAdminMiddleware);

  router.get('/', async (c) => {
    const { env, db } = adminScope(c);
    return c.json(await buildOperationsOverview(env, db));
  });

  // Registered before `/:key` so the static path wins the match.
  router.get('/margin', async (c) => {
    const { env, db } = adminScope(c);
    return c.json(await loadMarginOverview(env, db));
  });

  router.patch('/:key', async (c) => {
    const key = c.req.param('key');
    const body = await parseOptionalBody(c, EnabledBody);
    if (typeof body.enabled !== 'boolean') return c.json({ error: 'enabled must be a boolean.' }, 400);
    const { env, db, audit } = adminScope(c);
    let view;
    try {
      view = await setOperationEnabled(env, db, key, body.enabled);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not persist the operation switch.' }, 503);
    }
    if (!view) return c.json({ error: `Unknown operation '${key}'.` }, 404);
    await audit('OPERATION_CONTROL_CHANGED', { operation: key, enabled: body.enabled });
    return c.json(view);
  });

  router.post('/:key/run', async (c) => {
    const key = c.req.param('key');
    const body = await parseOptionalBody(c, RunBody);
    const { env, db, actorId, audit } = adminScope(c);
    const outcome = await runOperationAsAdmin(env, db, key, { actorUserId: actorId, trigger: body.trigger, confirm: body.confirm });
    if (outcome.kind === 'unknown') return c.json({ error: `Unknown operation '${key}'.` }, 404);
    if (outcome.kind === 'confirm_required') {
      return c.json({ error: 'confirm_required', message: `'${key}' can start billable agent runs across tenants; resend with confirm: true.` }, 409);
    }
    await audit('OPERATION_RUN', {
      operation: key, trigger: body.trigger ?? 'manual', ok: outcome.result.ok, skipped: outcome.result.skipped ?? null,
    });
    return c.json(outcome.result);
  });

  return router;
}

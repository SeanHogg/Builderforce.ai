/**
 * `/api/projects/:projectId/backend/server-conversion` — converting a hand-written
 * Express/Hono server into canvas handlers (HOST-G015).
 *
 *   GET  /         detected server, per-route plan, live state, proposals, approvals
 *   POST /apply    write the converted handlers ({ planHash, accept?: [{ name, hash }] })
 *   POST /agent    ask an agent to convert what the rules could not
 *
 * A hand-written server never runs on the hosted site; its routes are converted into
 * handlers instead. Thin: every decision is in `application/backend/serverConversion/`.
 * Every route is tenant-scoped through {@link assertProject} (another tenant's project
 * is a 404), and the two writes need DEVELOPER.
 */

import { Hono, type Context } from 'hono';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import type { Env, HonoEnv } from '../../env';
import { TenantRole } from '../../domain/shared/types';
import { recordActivity, resolveActorFromContext } from '../../application/activity/activityLog';
import { regenerateBackend } from '../../application/backend/regenerateBackend';
import { applyServerConversion, planServerConversion, type ConversionScope } from '../../application/backend/serverConversion/service';
import { serverConversionView } from '../../application/backend/serverConversion/view';
import { launchConversionAgent } from '../../application/backend/serverConversion/agentRun';
import { assertProject } from './projectScope';
import { parseBody, z } from './requestBody';

const ConversionApplyBody = z.object({
  planHash: z.string().min(1).max(128),
  accept: z.array(z.object({ name: z.string().min(1).max(64), hash: z.string().min(1).max(128) })).max(200).optional(),
});

type Scoped =
  | { ok: true; scope: ConversionScope; project: { id: number; name: string }; env: Env & { UPLOADS: R2Bucket } }
  | { ok: false; response: Response };

/** The tenant, the project in the path, and the workspace bucket — or the response that refuses. */
async function conversionScopeFrom(db: Db, c: Context<HonoEnv>): Promise<Scoped> {
  const tenantId = c.get('tenantId') as number;
  const project = await assertProject(db, tenantId, c.req.param('projectId') ?? '');
  if (!project) return { ok: false, response: c.json({ error: 'Project not found' }, 404) };
  const env = c.env as Env & { UPLOADS?: R2Bucket };
  if (!env.UPLOADS) return { ok: false, response: c.json({ error: 'Storage is not configured' }, 503) };
  return {
    ok: true,
    project,
    env: env as Env & { UPLOADS: R2Bucket },
    scope: { env, db, bucket: env.UPLOADS, tenantId, projectId: project.id },
  };
}

export function createProjectServerConversionRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  // Scoped to conversion's own paths (`/*` covers the bare path too): this router shares
  // the `/api/projects` mount, and a catch-all `use('*')` would gate its siblings as well.
  router.use('/:projectId/backend/server-conversion/*', authMiddleware);

  router.get('/:projectId/backend/server-conversion', async (c) => {
    const scoped = await conversionScopeFrom(db, c);
    if (!scoped.ok) return scoped.response;
    return c.json(await serverConversionView(scoped.scope));
  });

  router.post('/:projectId/backend/server-conversion/apply', requireRole(TenantRole.DEVELOPER), async (c) => {
    const scoped = await conversionScopeFrom(db, c);
    if (!scoped.ok) return scoped.response;
    const { scope, project, env } = scoped;

    const body = await parseBody(c, ConversionApplyBody);
    const applied = await applyServerConversion(scope, body.planHash, body.accept ?? []);
    if (!applied.ok) return c.json({ error: applied.reason }, applied.status);
    await regenerateBackend(db, env, scope.tenantId, project);
    await recordActivity(env, db, {
      tenantId: scope.tenantId,
      projectId: project.id,
      actor: await resolveActorFromContext(env, db, c),
      verb: 'backend.server_conversion.applied',
      targetType: 'project',
      targetId: project.id,
      targetLabel: project.name,
      summary: `Server routes converted to handlers: ${applied.result.written.length} written, ${applied.result.removed.length} removed.`,
      metadata: { ...applied.result, rejected: applied.rejected },
    });
    return c.json({ ok: true, ...applied.result, rejected: applied.rejected });
  });

  router.post('/:projectId/backend/server-conversion/agent', requireRole(TenantRole.DEVELOPER), async (c) => {
    const scoped = await conversionScopeFrom(db, c);
    if (!scoped.ok) return scoped.response;
    const { scope, project, env } = scoped;

    const plan = await planServerConversion(scope);
    if (!plan) return c.json({ error: 'No server was detected in this project' }, 404);
    const actor = await resolveActorFromContext(env, db, c);
    const run = await launchConversionAgent({
      env, db, tenantId: scope.tenantId, projectId: project.id,
      actor, actorId: (c.get('userId') as string) ?? null, plan,
    });
    // `code` (when set) is from the shared vocabulary, so the panel shows it translated.
    if (!run.ok) return c.json({ error: run.reason, ...(run.code ? { code: run.code } : {}) }, run.status);
    await recordActivity(env, db, {
      tenantId: scope.tenantId,
      projectId: project.id,
      actor,
      verb: 'backend.server_conversion.agent_started',
      targetType: 'task',
      targetId: run.taskId,
      summary: 'Asked an agent to convert the server routes the rules could not.',
      metadata: { executionId: run.executionId, refusal: run.refusal, refusalDetail: run.refusalDetail },
    });
    return c.json(run);
  });

  return router;
}

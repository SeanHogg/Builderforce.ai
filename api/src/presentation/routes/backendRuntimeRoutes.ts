/**
 * `/api/backend-runtime` — the callback surface a SELF-HOSTED backend uses.
 *
 *   GET  /projects/:projectId/collections/:name   read a site collection
 *   POST /projects/:projectId/collections/:name   append one record (`dataWrite`, HOST-G015)
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * A handler's `data` step reads back what the project's own site collected — the
 * counterpart to the public write endpoint, and the thing that lets a page be
 * built out of what a form gathered. On the Builderforce-hosted ingress that
 * read happens in-process.
 *
 * A backend deployed into the customer's own cloud has no such access, so before
 * this route existed the generated code SILENTLY DROPPED every `data` step: a
 * handler that worked perfectly on the platform returned an empty list the day it
 * was moved to AWS, with nothing anywhere saying why. That is the worst class of
 * migration bug — the system does not fail, it quietly stops being right.
 *
 * ── WHY IT IS NOT ON `/api/projects/:id` ────────────────────────────────────
 * That router authenticates a user JWT. The caller here is a deployed backend
 * holding a tenant API key (`bfk_*`), which is the same credential its model
 * calls already use — so it authenticates through {@link requireTenantAccess},
 * exactly as the gateway and the semantic cache do.
 *
 * ── WHY THE PROJECT IS RE-SCOPED ────────────────────────────────────────────
 * The project id comes off the URL, and a key is scoped to a TENANT rather than
 * to a project. Without the ownership check any customer's deployed backend could
 * read any other project's signup list in their own workspace by changing one
 * number in a URL.
 */

import { parseBody, z } from './requestBody';
import { RequestValidationError } from '../../domain/shared/errors';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { HonoEnv } from '../../env';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import { findProjectForTenant } from '../../application/backend';
import { siteCollectionWriter } from '../../application/backend/siteCollectionWriter';
import { listSiteRecordsForHandler, MAX_PAYLOAD_BYTES } from '../../application/ide/siteData';
import { accessOrRefusal } from './llm/access';

/** Same ceiling the in-process runtime applies — a handler runs inside a
 *  webhook's latency budget wherever it happens to be deployed. */
const writeBody = z.object({ record: z.record(z.string(), z.unknown()) });
const MAX_LIMIT = 100;

/** Room for the `{ "record": … }` wrapper around a submission at the submit cap. */
const RECORD_ENVELOPE_BYTES = 1024;
const MAX_WRITE_BODY_BYTES = MAX_PAYLOAD_BYTES + RECORD_ENVELOPE_BYTES;

const capWriteBody = bodyLimit({
  maxSize: MAX_WRITE_BODY_BYTES,
  onError: (c) => c.json({ error: `Submission is larger than ${MAX_PAYLOAD_BYTES} bytes.`, code: 'payload_too_large' }, 413),
});

export function createBackendRuntimeRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/projects/:projectId/collections/:name', async (c) => {
    const access = await accessOrRefusal(c);
    if (access instanceof Response) return access;

    const project = await findProjectForTenant(db, access.tenantId, Number(c.req.param('projectId')));
    // 404 rather than 403: the existence of another tenant's project is itself
    // information, and a deployed backend has no business learning it.
    if (!project) return c.json({ error: 'Project not found' }, 404);

    const rawLimit = Number(c.req.query('limit'));
    const matchField = c.req.query('matchField');
    const matchValue = c.req.query('matchValue');

    const read = await listSiteRecordsForHandler({
      db,
      tenantId: access.tenantId,
      projectId: project.id,
      collectionName: c.req.param('name'),
      limit: Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, MAX_LIMIT) : undefined,
      // Both halves or neither — one alone silently returns everything, which is
      // the same mistake the handler parser rejects at authoring time.
      match: matchField && matchValue !== undefined ? { field: matchField, value: matchValue } : undefined,
    });

    return c.json(read);
  });

  /**
   * The WRITE half: a self-hosted handler's `dataWrite` step (HOST-G015). Not a new
   * write path — the platform's own `dataWrite` port (`siteCollectionWriter`), which is
   * the public form endpoint's `submitSiteRecord`: the collection must exist and accept
   * public writes, the payload is size-capped, and the per-collection daily ceiling is
   * the same counted window. A refusal keeps that endpoint's status. The body is capped
   * BEFORE it is read (declared `content-length` and the streamed bytes both), at the
   * form submit's own cap plus the `{ "record": … }` envelope — never parsed whole first.
   */
  router.post('/projects/:projectId/collections/:name', capWriteBody, async (c) => {
    const access = await accessOrRefusal(c);
    if (access instanceof Response) return access;

    const project = await findProjectForTenant(db, access.tenantId, Number(c.req.param('projectId')));
    if (!project) return c.json({ error: 'Project not found' }, 404);

    const body = await parseBody(c, writeBody).catch((error: unknown) => {
      if (error instanceof RequestValidationError) return null;
      throw error;
    });
    if (!body) return c.json({ error: 'Send { "record": { … } }' }, 400);
    const write = siteCollectionWriter(c.env, db, access.tenantId, project.id);
    const result = await write({ collection: c.req.param('name'), record: body.record });
    if (!result.ok) return c.json({ error: result.error ?? 'The write was refused' }, (result.status ?? 502) as ContentfulStatusCode);
    return c.json({ ok: true, id: result.id ?? null }, 201);
  });

  return router;
}

/**
 * `POST /api/ide/datasets/build` — build a training dataset from any registered source
 * (docs/specs/own-model.md §4, Knowledge → dataset): `knowledge-pack`, `run-traces`,
 * `canvas-import` or `generate`.
 *
 *   body: { projectId, source, name?, method?: rag-index|lora|cpt|full, evalRatio?, seed?, options? }
 *   201:  the dataset row (snake_case, as `GET /api/ide/datasets/:id`) + { manifest, traceId }
 *
 * `GET /api/ide/datasets/sources` — the registered source ids, read from the same registry the
 * build validates against, so the Model Studio's source picker (web, VSIX, Synapse) never lists
 * a source the build would refuse.
 *
 *   200:  { sources: [{ id }] }
 *
 * Thin: tenant auth (build: developer role) + project ownership → `buildDataset` → status. A `generate` build answers
 * once generation finishes; `POST /datasets/generate` is the streaming door for it.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { TenantRole } from '../../domain/shared/types';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { requestDb } from '../../application/shared/dbHandle';
import { projectInTenant } from '../../application/project/projectOwnership';
import { buildDataset } from '../../application/dataset/buildDataset';
import { DATASET_SOURCES, DATASET_SOURCE_IDS } from '../../application/dataset/sources';
import { datasetViewById } from '../../application/dataset/datasetView';
import { parseBody, z, zProjectId } from './requestBody';
import { ARTIFACT_STORAGE_NOT_CONFIGURED, TRAIN_METHOD_IDS } from './artifactHttp';
import { buildFailureStatus, datasetServicesFor } from './ideDatasetHttp';

const BuildDatasetBody = z.object({
  projectId: zProjectId,
  source: z.string().trim().refine((s) => DATASET_SOURCE_IDS.includes(s), { message: `source must be one of: ${DATASET_SOURCE_IDS.join(', ')}` }),
  name: z.string().trim().max(200).optional(),
  method: z.enum(TRAIN_METHOD_IDS).optional(),
  evalRatio: z.number().min(0).max(0.5).optional(),
  seed: z.string().trim().max(200).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
});

export function createIdeDatasetBuildRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/datasets/sources', authMiddleware, (c) => c.json({ sources: DATASET_SOURCES.map((s) => ({ id: s.id })) }));

  // Building a dataset writes tenant storage and feeds training: the developer role, as creating a training job.
  router.post('/datasets/build', authMiddleware, requireRole(TenantRole.DEVELOPER), async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, BuildDatasetBody);
    if (!(await projectInTenant(db, tenantId, body.projectId))) return c.json({ error: 'Project not found' }, 404);
    const services = datasetServicesFor(c, db);
    if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const built = await buildDataset(services, {
      tenantId,
      projectId: body.projectId,
      source: body.source,
      name: body.name ?? null,
      ...(body.method ? { method: body.method } : {}),
      ...(body.evalRatio !== undefined ? { evalRatio: body.evalRatio } : {}),
      ...(body.seed ? { seed: body.seed } : {}),
      options: body.options ?? {},
    });
    if (!built.ok) return c.json({ error: built.error, code: built.code, traceId: built.traceId }, buildFailureStatus(built.code));
    const dataset = await datasetViewById(db, built.datasetId);
    return c.json({ ...dataset!, manifest: built.manifest, traceId: built.traceId }, 201);
  });

  return router;
}

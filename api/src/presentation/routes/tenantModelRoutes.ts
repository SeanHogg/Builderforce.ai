/**
 * Tenant model ("LLM") routes — /api/llm/models/*
 *
 * CRUD over the tenant_models table (migration 0211): a tenant defines named,
 * reusable model configs ({ base model + system prompt + params + optional persona
 * / BYO key }) that any cloud agent, on-prem host, or the Designer Brain selects by
 * the ref `tenant_model:<slug>`. All routes are tenant-scoped via the tenant JWT.
 *
 *   GET    /api/llm/models        This tenant's models
 *   POST   /api/llm/models        Create a model   (developer)
 *   PATCH  /api/llm/models/:id    Update a model   (developer)
 *   DELETE /api/llm/models/:id    Delete a model   (developer)
 */
import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import {
  listTenantModels,
  createTenantModel,
  updateTenantModel,
  deleteTenantModel,
} from '../../application/llm/tenantModelService';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { parseBody, z, zNonEmptyString } from './requestBody';
import { MODEL_ROLES, type ModelRole } from '@builderforce/agent-tools';

/** The editable fields of a tenant model (`TenantModelInput`); create requires `name`. */
const ModelPatchBody = z.object({
  name: zNonEmptyString.optional(),
  baseModel: z.string().nullable().optional(),
  systemPrompt: z.string().nullable().optional(),
  // Sampling params plus `roles`: the routing roles a promoted model opts into
  // (`modelArtifacts/tenantRoutingRows.ts`). Any other key passes through unchanged.
  params: z.object({ roles: z.array(z.enum(MODEL_ROLES as [ModelRole, ...ModelRole[]])).optional() })
    .catchall(z.unknown())
    .nullable()
    .optional(),
  personaId: z.string().nullable().optional(),
  providerKey: z.string().nullable().optional(),
  trainedModelRef: z.string().nullable().optional(),
  visibility: z.enum(['private', 'tenant']).optional(),
});
const ModelCreateBody = ModelPatchBody.extend({ name: zNonEmptyString });

export function createTenantModelRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);

  router.get('/', async (c) => {
    const tenantId = c.get('tenantId') as number;
    const models = await listTenantModels(c.env as Env, db, tenantId);
    return c.json({ models });
  });

  router.post('/', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const userId = c.get('userId') as string | undefined;
    const body = await parseBody(c, ModelCreateBody);
    const model = await createTenantModel(c.env as Env, db, tenantId, userId ?? null, body);
    if (!model) throw new Error('tenant_models insert returned no row');
    return c.json(model, 201);
  });

  router.patch('/:id', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    const body = await parseBody(c, ModelPatchBody);
    const model = await updateTenantModel(c.env as Env, db, tenantId, id, body);
    if (!model) return c.json({ error: 'Model not found' }, 404);
    return c.json(model);
  });

  router.delete('/:id', requireRole(TenantRole.DEVELOPER), async (c) => {
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    const ok = await deleteTenantModel(c.env as Env, db, tenantId, id);
    if (!ok) return c.json({ error: 'Model not found' }, 404);
    return c.json({ deleted: true });
  });

  return router;
}

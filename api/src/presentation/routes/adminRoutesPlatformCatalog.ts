/**
 * Superadmin platform catalogue: persona CRUD and project governance.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { InternalError } from '../../domain/shared/errors';
import { parseBody } from './requestBody';
import { PersonaCreateBody, PersonaPatchBody, ProjectGovernanceBody } from './adminRoutes.schemas';
import { finiteIdParam } from './adminRouteIdParam';
import { requestDb } from '../../application/shared/dbHandle';
import { listProjectsForGovernance, updateProjectGovernance } from '../../application/admin/adminProjectGovernance';
import {
  createPlatformPersona,
  deletePlatformPersona,
  listPlatformPersonas,
  platformPersonaView,
  updatePlatformPersona,
} from '../../application/persona/platformPersonaCatalog';

export function createAdminPlatformCatalogRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // Platform persona CRUD. The catalogue owns the table and its invalidation;
  // admin differs from the public readers only by scope.
  router.get('/personas', async (c) => {
    const rows = await listPlatformPersonas(c.env, requestDb(c), 'admin');
    return c.json({ personas: rows.map(platformPersonaView) });
  });

  router.post('/personas', async (c) => {
    const body = await parseBody(c, PersonaCreateBody);
    const name = body.name?.trim();
    if (!name) return c.json({ error: 'name is required' }, 400);
    const inserted = await createPlatformPersona(c.env, requestDb(c), { ...body, name });
    if (!inserted) throw new InternalError('Insert failed');
    return c.json({ persona: platformPersonaView(inserted) }, 201);
  });

  router.patch('/personas/:id', async (c) => {
    const id = finiteIdParam(c.req.param('id'));
    if (id === null) return c.json({ error: 'Invalid id' }, 400);
    const body = await parseBody(c, PersonaPatchBody);
    const updated = await updatePlatformPersona(c.env, requestDb(c), id, body);
    if (!updated) return c.json({ error: 'Persona not found' }, 404);
    return c.json({ persona: platformPersonaView(updated) });
  });

  router.delete('/personas/:id', async (c) => {
    const id = finiteIdParam(c.req.param('id'));
    if (id === null) return c.json({ error: 'Invalid id' }, 400);
    if (!(await deletePlatformPersona(c.env, requestDb(c), id))) return c.json({ error: 'Persona not found' }, 404);
    return c.json({ ok: true });
  });

  // GET /projects — list all projects (for the Governance tab)
  router.get('/projects', async (c) => {
    return c.json({ projects: await listProjectsForGovernance(requestDb(c)) });
  });

  // PATCH /projects/:id/governance — update project governance
  router.patch('/projects/:id/governance', async (c) => {
    const id = finiteIdParam(c.req.param('id'));
    if (id === null) return c.json({ error: 'Invalid id' }, 400);
    const body = await parseBody(c, ProjectGovernanceBody);
    const project = await updateProjectGovernance(requestDb(c), id, body.governance);
    if (!project) return c.json({ error: 'Project not found' }, 404);
    return c.json({ project });
  });

  return router;
}

/**
 * The workforce-agent registry under `/api/ide/agents*` — list, publish, read, package, the Mamba
 * state, knowledge ingestion — plus the inference routes (`ideAgentInferenceRoutes.ts`). Mounted by
 * `createIdeRoutes` (ideRoutes.ts) at the same paths, behind its `authMiddleware`; it adds none of
 * its own. Agents are tenant-owned via their project (`projectInTenant`).
 */
import { Hono } from 'hono';
import type { Env, HonoEnv } from '../../env';
import { recordHit, scopedHitKey } from '../../application/counters/hitCounters';
import { requestDb } from '../../application/shared/dbHandle';
import { requireRole } from '../middleware/authMiddleware';
import { assertMinRole } from '../../domain/shared/roleRefusal';
import { TenantRole } from '../../domain/shared/types';
import { ingestAgentKnowledge } from '../../application/agent/agentKnowledge';
import { agentModelFailureStatus, registerAgentModel } from '../../application/agent/agentTenantModel';
import { inferenceModeWithMamba, readAgentModelSource } from '../../application/agent/agentModelSource';
import {
  findPublicAgent, findPublicAgentMambaState, listPublicAgents, ownedAgentProjectId, publishIdeAgent, writeAgentMambaState,
} from '../../application/agent/ideAgentRegistry';
import { parseBody, z, zNonEmptyString, zProjectId } from './requestBody';
import { ARTIFACT_STORAGE_NOT_CONFIGURED } from './artifactHttp';
import { modelArtifactServices } from '../../application/modelArtifacts/modelArtifactServices';
import { projectInTenant } from '../../application/project/projectOwnership';
import { createIdeAgentInferenceRoutes } from './ideAgentInferenceRoutes';
// The table reads and writes behind these routes are `application/agent/ideAgentRegistry.ts`.

/** A key that must be PRESENT (`z.unknown()` alone admits an absent key). */
const zPresent = z.unknown().refine((v) => v !== undefined, { message: 'Required' });

const PublishAgentBody = z.object({
  project_id: zProjectId,
  job_id: z.string().optional(),
  name: zNonEmptyString,
  title: z.string(),
  bio: z.string(),
  skills: z.array(z.string()).optional(),
  base_model: zNonEmptyString,
  lora_rank: z.number().optional(),
  r2_artifact_key: z.string().optional(),
  /** The training job's stored artifact (`model_artifacts`): registered as the agent's model. */
  artifact_id: z.string().min(1).optional(),
  resume_md: z.string().optional(),
  eval_score: z.number().optional(),
  mamba_state: z.unknown().optional(),
  package_version: z.string().optional(),
});
const MambaSnapshotBody = z.looseObject({ data: zPresent, dim: zPresent, order: zPresent, channels: zPresent, step: zPresent });
const IngestKnowledgeBody = z.object({
  text: z.string().optional(),
  documents: z.array(z.object({ name: z.string().optional(), text: z.string().optional() })).optional(),
});

export function createIdeAgentRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // The SAME registry `GET /api/workforce/agents` serves — one predicate, so the two
  // listings cannot disagree about what "published" means.
  router.get('/agents', async (c) => c.json(await listPublicAgents(requestDb(c))));

  router.post('/agents', async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const body = await parseBody(c, PublishAgentBody);
    // Plain marketplace listings remain open. Publishing weights or state needs the model write role.
    if (body.artifact_id || body.r2_artifact_key || body.mamba_state) await requireRole(TenantRole.DEVELOPER)(c, async () => {});
    const projectId = body.project_id;
    if (!(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Project not found' }, 404);
    const id = crypto.randomUUID();
    const skillsJson = JSON.stringify(body.skills ?? []);
    const hasLora = !!body.r2_artifact_key;
    const hasMamba = !!body.mamba_state;
    // The training job's artifact becomes the agent's REGISTERED model (`tenant_model_id`).
    let agentModel: { tenantModelId: string; inferenceMode: 'base' | 'lora' | 'hybrid' } | null = null;
    if (body.artifact_id) {
      const services = modelArtifactServices(c.env, db);
      if (!services) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
      const registered = await registerAgentModel(services.register, {
        tenantId, createdBy: (c.get('userId') as string | undefined) ?? null, artifactId: body.artifact_id, name: body.name, hasMamba,
      });
      if (!registered.ok) return c.json({ error: registered.reason, code: registered.code }, agentModelFailureStatus(registered.code));
      agentModel = registered;
    }
    const inferenceMode = agentModel?.inferenceMode ?? (hasLora && hasMamba ? 'hybrid' : hasLora ? 'lora' : 'base');
    const packageVersion = body.package_version ?? (hasMamba ? '2.0' : hasLora ? '1.0' : '1.0');
    const mambaStateJson = hasMamba ? JSON.stringify(body.mamba_state) : null;
    // `tenant_id` MUST be written: it is what scopes the agent to this workspace.
    // Omitting it (as this INSERT previously did) left every agent published through
    // this route with tenant_id = NULL — i.e. owned by no tenant at all.
    // Publishing a trained agent (status 'active', carries its eval_score) makes it appear in
    // the public workforce registry; `publishIdeAgent` drops the cached listing.
    const row = await publishIdeAgent(c.env as Env, db, {
      id, tenantId, projectId, jobId: body.job_id ?? null, name: body.name,
      title: body.title, bio: body.bio, skills: skillsJson, baseModel: body.base_model,
      // `r2_artifact_key` is the legacy adapter key: the client sends it only for a job trained
      // before artifacts existed; a new job sends `artifact_id`, which sets `tenant_model_id` (1422).
      loraRank: body.lora_rank ?? null, r2ArtifactKey: body.r2_artifact_key ?? null,
      ...(agentModel ? { tenantModelId: agentModel.tenantModelId } : {}),
      resumeMd: body.resume_md ?? null, status: 'active', hireCount: 0,
      evalScore: body.eval_score ?? null, packageVersion,
      mambaState: mambaStateJson ? JSON.parse(mambaStateJson) : null, inferenceMode,
    });
    return c.json(row, 201);
  });

  router.get('/agents/:id', async (c) => {
    const row = await findPublicAgent(requestDb(c), c.req.param('id'));
    if (!row) return c.json({ error: 'Agent not found' }, 404);
    return c.json(row);
  });

  router.get('/agents/:id/package', async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const agent = await findPublicAgent(db, agentId);
    if (!agent) return c.json({ error: 'Agent not found' }, 404);
    // Buffered, not awaited per request: a pull of a public package is a read, and the
    // usage counter is applied by the `hit-counters` sweep (request_count + last_used_at).
    await recordHit(c.env as Env, db, 'agent.package', scopedHitKey(Number(agent.tenant_id), agentId));
    const skills: string[] = Array.isArray(agent.skills) ? agent.skills : JSON.parse(typeof agent.skills === 'string' ? agent.skills : '[]');
    const mambaState = agent.mamba_state ?? null;
    const basePkg = {
      platform: 'builderforce.ai' as const,
      name: agent.name as string,
      title: agent.title as string,
      bio: agent.bio as string,
      skills,
      base_model: agent.base_model as string,
      lora_config: { rank: (agent.lora_rank as number) ?? 8, alpha: ((agent.lora_rank as number) ?? 8) * 2, target_modules: ['q_proj', 'v_proj'] },
      training_job_id: agent.job_id as string | undefined,
      r2_artifact_key: agent.r2_artifact_key as string | undefined,
      // The registered model the gateway serves `workforce-<id>` through (1422); null before registration.
      tenant_model_id: (agent.tenant_model_id as string | null) ?? undefined,
      resume_md: agent.resume_md as string | undefined,
      created_at: agent.created_at.toISOString(),
    };
    const pkg = mambaState
      ? { version: '2.0' as const, ...basePkg, mamba_state: mambaState }
      : { version: '1.0' as const, ...basePkg };
    const safeName = (agent.name as string).replace(/\s+/g, '-').toLowerCase().replace(/[^\w-]/g, '').replace(/^-+|-+$/g, '') || 'agent';
    c.header('Content-Disposition', `attachment; filename="${safeName}-package.json"`);
    return c.json(pkg);
  });

  router.get('/agents/:id/mamba-state', async (c) => {
    const agent = await findPublicAgentMambaState(requestDb(c), c.req.param('id'));
    if (!agent) return c.json({ error: 'Agent not found' }, 404);
    if (!agent.mamba_state) return c.json({ error: 'No mamba state stored for this agent' }, 404);
    return c.json(agent.mamba_state);
  });

  router.put('/agents/:id/mamba-state', requireRole(TenantRole.DEVELOPER), async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    // Owner-only write: an agent's brain state may only be overwritten by the tenant
    // whose project owns it (reads stay marketplace-public for hiring/inference).
    // The same read gives the owner check and the agent's registered artifact, which THE label rule
    // (`resolveInferenceMode`) reads: an agent registered by artifact id has no raw key and is still `hybrid`.
    const source = await readAgentModelSource(db, tenantId, agentId);
    if (!source || !(await projectInTenant(db, tenantId, Number(source.projectId)))) return c.json({ error: 'Agent not found' }, 404);
    const snapshot = await parseBody(c, MambaSnapshotBody);
    const row = await writeAgentMambaState(db, tenantId, agentId, snapshot, inferenceModeWithMamba(source));
    if (!row) return c.json({ error: 'Agent not found' }, 404);
    return c.json({ ok: true, agent_id: agentId, package_version: row.package_version, inference_mode: row.inference_mode });
  });

  // ── Knowledge ingestion ──────────────────────────────────────────────────
  // Ingest proprietary documents for a published agent: chunk → store → make
  // recallable at inference (grounded context). Replace semantics — re-ingesting
  // supersedes the agent's prior knowledge set. Body: { text?, documents?[] }.
  router.post('/agents/:id/ingest', requireRole(TenantRole.DEVELOPER), async (c) => {
    const agentId = c.req.param('id');
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const projectId = await ownedAgentProjectId(db, tenantId, agentId);
    if (projectId === 'account') assertMinRole(c.get('role'), TenantRole.OWNER);
    else if (projectId === null || !(await projectInTenant(db, tenantId, projectId))) return c.json({ error: 'Agent not found' }, 404);
    const body = await parseBody(c, IngestKnowledgeBody);
    const docs = [
      ...(body.text?.trim() ? [{ text: body.text }] : []),
      ...((body.documents ?? []).filter((d): d is { name?: string; text: string } => Boolean(d?.text?.trim()))),
    ];
    if (docs.length === 0) return c.json({ error: 'text or documents required' }, 400);
    const chunks = await ingestAgentKnowledge(c.env, db, tenantId, agentId, docs, { projectId: projectId === 'account' ? null : projectId, userId: c.get('userId') });
    return c.json({ chunks });
  });

  router.route('/', createIdeAgentInferenceRoutes());
  return router;
}

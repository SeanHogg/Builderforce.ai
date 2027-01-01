/**
 * The workforce-agent registry's reads and writes behind `/api/ide/agents*`
 * (presentation/routes/ideAgentRoutes.ts, ideAgentInferenceRoutes.ts — moved out of ideRoutes.ts
 * with them, the SQL unchanged), so the routes never touch
 * a table. Public reads use the SAME predicate `GET /api/workforce/agents` serves
 * (`publicAgentScope`); owner writes are scoped to the caller's tenant.
 */
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { agentInferenceLogs, ideAgents } from '../../infrastructure/database/schema';
import { invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { PUBLIC_LIST_CACHE_KEY } from '../workforce/agentDirectory';
import { publicAgentScope } from '../marketplace/publicAgentScope';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';

/** Complete workforce-agent wire projection. Keeps the established snake_case API keys while
 *  letting Drizzle own every column mapping (including ISO timestamps). */
export const agentRow = {
  id: ideAgents.id,
  tenant_id: ideAgents.tenantId,
  project_id: ideAgents.projectId,
  job_id: ideAgents.jobId,
  name: ideAgents.name,
  builtin_kind: ideAgents.builtinKind,
  role_keys: ideAgents.roleKeys,
  area: ideAgents.area,
  title: ideAgents.title,
  bio: ideAgents.bio,
  skills: ideAgents.skills,
  base_model: ideAgents.baseModel,
  status: ideAgents.status,
  hire_count: ideAgents.hireCount,
  runtime_support: ideAgents.runtimeSupport,
  preferred_runtime: ideAgents.preferredRuntime,
  runtime_surface: ideAgents.runtimeSurface,
  psychometric: ideAgents.psychometric,
  price_cents: ideAgents.priceCents,
  pricing_model: ideAgents.pricingModel,
  price_unit: ideAgents.priceUnit,
  eval_score: ideAgents.evalScore,
  published: ideAgents.published,
  lora_rank: ideAgents.loraRank,
  r2_artifact_key: ideAgents.r2ArtifactKey,
  tenant_model_id: ideAgents.tenantModelId,
  resume_md: ideAgents.resumeMd,
  package_version: ideAgents.packageVersion,
  mamba_state: ideAgents.mambaState,
  inference_mode: ideAgents.inferenceMode,
  request_count: ideAgents.requestCount,
  last_used_at: ideAgents.lastUsedAt,
  created_at: ideAgents.createdAt,
  updated_at: ideAgents.updatedAt,
} as const;

/** The published agents, most hired first (bounded). */
export function listPublicAgents(db: Db) {
  return db.select(agentRow).from(ideAgents)
    .where(publicAgentScope(isNotNull(ideAgents.tenantId)))
    .orderBy(desc(ideAgents.hireCount), desc(ideAgents.createdAt)).limit(LIST_ROW_CAP);
}

/** One published agent, or undefined. */
export async function findPublicAgent(db: Db, agentId: string) {
  const [row] = await db.select(agentRow).from(ideAgents)
    .where(publicAgentScope(eq(ideAgents.id, agentId), isNotNull(ideAgents.tenantId)))
    .limit(1);
  return row;
}

/** A published agent's stored Mamba state (undefined: no such agent). */
export async function findPublicAgentMambaState(db: Db, agentId: string) {
  const [agent] = await db.select({ mamba_state: ideAgents.mambaState, package_version: ideAgents.packageVersion })
    .from(ideAgents)
    .where(publicAgentScope(eq(ideAgents.id, agentId), isNotNull(ideAgents.tenantId)))
    .limit(1);
  return agent;
}

/**
 * Insert a published agent and drop the cached public listing, so the new agent and its
 * evaluation score show up immediately.
 */
export async function publishIdeAgent(env: Env, db: Db, values: typeof ideAgents.$inferInsert) {
  const [row] = await db.insert(ideAgents).values(values).returning(agentRow);
  await invalidateCached(env, PUBLIC_LIST_CACHE_KEY);
  return row!;
}

/** Overwrite the tenant's own agent's Mamba state (package 2.0); undefined when it is not theirs. */
export async function writeAgentMambaState(db: Db, tenantId: number, agentId: string, snapshot: unknown, inferenceMode: string) {
  const [row] = await db.update(ideAgents).set({
    mambaState: snapshot,
    packageVersion: '2.0',
    inferenceMode,
    updatedAt: new Date(),
  }).where(and(eq(ideAgents.id, agentId), eq(ideAgents.tenantId, tenantId))).returning({
    id: ideAgents.id,
    package_version: ideAgents.packageVersion,
    inference_mode: ideAgents.inferenceMode,
  });
  return row;
}

/** The tenant's agent home. Missing agents never resolve to the account. */
export async function ownedAgentProjectId(db: Db, tenantId: number, agentId: string): Promise<number | 'account' | null> {
  const [agent] = await db
    .select({ projectId: ideAgents.projectId })
    .from(ideAgents)
    .where(and(eq(ideAgents.id, agentId), eq(ideAgents.tenantId, tenantId)))
    .limit(1);
  return !agent ? null : agent.projectId === null ? 'account' : Number(agent.projectId);
}

/** One `agent_inference_logs` row for a workforce chat turn. */
export async function recordAgentInference(db: Db, entry: {
  id: string; agentId: string; latencyMs: number; status: string; inferenceMode: string; errorMessage?: string | null;
}): Promise<void> {
  await db.insert(agentInferenceLogs).values({
    id: entry.id,
    agentId: entry.agentId,
    modelRef: 'builderforce/workforce-' + entry.agentId,
    latencyMs: entry.latencyMs,
    status: entry.status,
    ...(entry.errorMessage !== undefined ? { errorMessage: entry.errorMessage } : {}),
    inferenceMode: entry.inferenceMode,
    createdAt: sql`NOW()`,
  });
}

/** Count one use of an agent (request_count + last_used_at), on its owning tenant's row. */
export async function countAgentUse(db: Db, agentId: string, tenantId: number): Promise<void> {
  await db.update(ideAgents).set({ requestCount: sql`${ideAgents.requestCount} + 1`, lastUsedAt: new Date() }).where(and(
    eq(ideAgents.id, agentId),
    eq(ideAgents.tenantId, tenantId),
  ));
}

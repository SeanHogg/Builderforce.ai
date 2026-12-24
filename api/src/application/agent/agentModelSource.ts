/**
 * What an agent's inference label is decided FROM: its registered model's artifact format, or —
 * for an agent the 1422 backfill did not give a registered model — its raw adapter key. The
 * label itself is THE rule `resolveInferenceMode` (agentPrompt.ts); nothing here restates it.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ideAgents, modelArtifacts, tenantModels } from '../../infrastructure/database/schema';
import { agentTenantModelJoin, tenantModelArtifactJoin } from './agentModelJoins';
import { resolveInferenceMode } from './agentPrompt';

export interface AgentModelSource {
  /** The project the agent belongs to (its owner check reads it). */
  projectId: number | null;
  /** The format of the agent's registered model's artifact; null when it has none. */
  artifactFormat: string | null;
  /** @deprecated (1422) The raw adapter key, read only when there is no registered artifact. */
  r2ArtifactKey: string | null;
}

/** The agent's model source, tenant-scoped; null when the tenant has no such agent. */
export async function readAgentModelSource(db: Db, tenantId: number, agentId: string): Promise<AgentModelSource | null> {
  const [row] = await db
    .select({ projectId: ideAgents.projectId, artifactFormat: modelArtifacts.format, r2ArtifactKey: ideAgents.r2ArtifactKey })
    .from(ideAgents)
    .leftJoin(tenantModels, agentTenantModelJoin)
    .leftJoin(modelArtifacts, tenantModelArtifactJoin)
    .where(and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.id, agentId)))
    .limit(1);
  return row
    ? { projectId: row.projectId ?? null, artifactFormat: row.artifactFormat ?? null, r2ArtifactKey: row.r2ArtifactKey ?? null }
    : null;
}

/** The label of an agent that now carries a Mamba state: `resolveInferenceMode` over its model source. */
export function inferenceModeWithMamba(source: AgentModelSource): 'base' | 'lora' | 'hybrid' {
  return resolveInferenceMode({
    name: '', title: '', bio: '', skills: null,
    artifact_format: source.artifactFormat,
    r2_artifact_key: source.r2ArtifactKey,
    mamba_state: true,
  });
}

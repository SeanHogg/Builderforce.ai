/**
 * THE join from a workforce agent to its registered model and that model's artifact
 * (docs/specs/own-model.md §3: an agent runs a registered model). Both hops stay inside the
 * agent's tenant, so a stale or foreign id never lends an agent another tenant's model. Every
 * read that needs an agent's artifact (the workforce resolve, the Mamba-state write) uses these
 * conditions, never a second spelling of them.
 */
import { and, eq } from 'drizzle-orm';
import { ideAgents, modelArtifacts, tenantModels } from '../../infrastructure/database/schema';

/** `ide_agents` → `tenant_models`: the agent's registered model, within the agent's tenant. */
export const agentTenantModelJoin = and(eq(tenantModels.id, ideAgents.tenantModelId), eq(tenantModels.tenantId, ideAgents.tenantId))!;

/** `tenant_models` → `model_artifacts`: that model's artifact, within the same tenant. */
export const tenantModelArtifactJoin = and(eq(modelArtifacts.id, tenantModels.artifactId), eq(modelArtifacts.tenantId, tenantModels.tenantId))!;

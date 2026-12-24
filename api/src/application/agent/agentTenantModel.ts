/**
 * A published workforce agent runs a REGISTERED model (docs/specs/own-model.md §3: "an agent
 * runs a registered model; it never holds a raw adapter key"). When the publish names the
 * training job's artifact, that artifact is registered as a tenant model through the ONE
 * `registerArtifact` use case and the agent points at it (`ide_agents.tenant_model_id`); the
 * gateway then serves it through `resolveTenantModel`, so an adapter is refused as
 * device-only and an Evermind artifact is served.
 */
import type { RegisterArtifactDeps, RegisterArtifactFailureCode } from '../modelArtifacts/registerArtifact';
import { registerArtifact } from '../modelArtifacts/registerArtifact';
import type { ArtifactRepository } from '../modelArtifacts/artifactRepository';
import { resolveInferenceMode } from './agentPrompt';

export interface AgentModelInput {
  tenantId: number;
  createdBy: string | null;
  artifactId: string;
  /** The agent's name, given to its tenant model. */
  name: string;
  /** Whether the agent carries a Mamba state (the `hybrid` label). */
  hasMamba: boolean;
}

export type AgentModelResult =
  | { ok: true; tenantModelId: string; format: string; inferenceMode: 'base' | 'lora' | 'hybrid' }
  | { ok: false; code: RegisterArtifactFailureCode; reason: string };

export async function registerAgentModel(deps: RegisterArtifactDeps, input: AgentModelInput): Promise<AgentModelResult> {
  const registered = await registerArtifact(deps, {
    tenantId: input.tenantId,
    artifactId: input.artifactId,
    createdBy: input.createdBy,
    name: input.name,
    visibility: 'tenant',
  });
  if (!registered.ok) return registered;
  const format = registered.artifact.format;
  return {
    ok: true,
    tenantModelId: registered.model.id,
    format,
    inferenceMode: resolveInferenceMode({
      name: input.name, title: '', bio: '', skills: null,
      artifact_format: format,
      ...(input.hasMamba ? { mamba_state: true } : {}),
    }),
  };
}

/**
 * The format of a CANDIDATE agent's artifact (the pre-publish validate): read through the artifact
 * port, tenant-scoped, nothing registered. Its format is what `resolveInferenceMode` labels the
 * candidate by, so a LoRA artifact validates as `lora`, exactly as it will publish. null = not found.
 */
export async function candidateArtifactFormat(
  artifacts: Pick<ArtifactRepository, 'findById'>,
  tenantId: number,
  artifactId: string,
): Promise<string | null> {
  return (await artifacts.findById(tenantId, artifactId))?.format ?? null;
}

/** The HTTP status a failed registration answers with. */
export function agentModelFailureStatus(code: RegisterArtifactFailureCode): 400 | 404 | 500 {
  if (code === 'artifact_not_found' || code === 'model_not_found') return 404;
  return code === 'register_failed' ? 500 : 400;
}

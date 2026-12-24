/**
 * advanceLiveProjectEvermind — Project Evermind joins the registry (docs/specs/own-model.md §3):
 * it is a `tenant_models` row with `live = true` whose artifact moves forward on every merge.
 * Its learning loop is unchanged; when it writes a new version, this registers that version's
 * R2 folder as a `model_artifacts` row (`registerExistingArtifact`) and re-points the project's
 * live registration at it (`registerArtifact`, which emits `own_model.register` with `live`).
 */
import { projectEvermindRef } from '../llm/projectEvermind/head';
import { registerArtifact, type RegisterArtifactDeps, type RegisterArtifactResult } from './registerArtifact';
import { registerExistingArtifact, type RegisterExistingArtifactDeps } from './registerExistingArtifact';

/** The files of one Project Evermind version (`projectEvermind/seeding.putProjectEvermindVersion`). */
export const PROJECT_EVERMIND_FILES: readonly string[] = ['model.evermind', 'tokenizer.json'];

export interface AdvanceLiveEvermindDeps {
  artifacts: RegisterExistingArtifactDeps;
  register: RegisterArtifactDeps;
}

export interface AdvanceLiveEvermindInput {
  tenantId: number;
  projectId: number;
  version: number;
  /** The project's Evermind name, for a live row created on its first version. */
  name?: string | null;
}

export type AdvanceLiveEvermindResult =
  | RegisterArtifactResult
  | { ok: false; code: 'missing_file' | 'invalid_files' | 'not_seeded'; reason: string };

export async function advanceLiveProjectEvermind(deps: AdvanceLiveEvermindDeps, input: AdvanceLiveEvermindInput): Promise<AdvanceLiveEvermindResult> {
  if (!(input.version >= 1)) return { ok: false, code: 'not_seeded', reason: 'version 0 has no weights' };
  const stored = await registerExistingArtifact(deps.artifacts, {
    tenantId: input.tenantId,
    format: 'evermind',
    r2Prefix: projectEvermindRef(input.tenantId, input.projectId, input.version),
    paths: PROJECT_EVERMIND_FILES,
    architecture: 'text',
  });
  if (!stored.ok) return stored;
  return registerArtifact(deps.register, {
    tenantId: input.tenantId,
    artifactId: stored.artifact.id,
    liveProjectId: input.projectId,
    name: input.name ?? null,
  });
}

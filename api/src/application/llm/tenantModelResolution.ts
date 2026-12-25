/**
 * Which engine a tenant model is served by, from the artifact it registers
 * (docs/specs/own-model.md §3–§4, Serve). Pure: the row and its artifact come in, the base the
 * cloud runs and the serving verdict come out.
 *
 *   artifact evermind   → the in-Worker `evermind/<r2Prefix>` vendor (the prefix IS the runtime ref)
 *   artifact any other  → `local-only`: the weights run on a device (bfi, onnx-web), never in the
 *                         Worker. The base is null, and the gateway / cloud run refuse with
 *                         {@link LocalOnlyModelError} rather than silently answering on a plan default
 *                         (`ModelArchitectureUnsupportedError` when no device could load it either).
 *   no artifact         → the legacy path: `baseModel`, else `trained_model_ref` as an Evermind ref
 *                         (rows the 1422 backfill did not reach; removed in the contract push).
 *                         An Evermind ref there must be the tenant's own (`owns`): one that is not
 *                         resolves to `not-owned` with no base, and {@link assertCloudServable}
 *                         refuses it with `OwnModelNotOwnedError` (403) — never served, never
 *                         silently swapped for a plan default.
 */
import { EVERMIND_VENDOR_PREFIX, type ArtifactFormat } from '@builderforce/model-artifact';
import { StatusError } from '../../domain/shared/errors';
import { assertLocalEngineLoads } from '../modelArtifacts/modelArchitectureRefusal';
import { evermindRefOf, OwnModelNotOwnedError } from '../modelArtifacts/ownedEvermindRef';

export type TenantModelServing =
  | { kind: 'cloud' }
  /** `architecture`: the GGUF family the device's engine must load (an adapter's is its base's), when known. */
  | { kind: 'local-only'; artifactId: string; format: ArtifactFormat; architecture?: string }
  | { kind: 'not-owned' };

/** Whether the tenant owns the Evermind weights at `ref` (`OwnModelRefScope.owns`). */
export type OwnsEvermindRef = (ref: string) => Promise<boolean>;

export interface ServingInputs {
  baseModel: string | null;
  trainedModelRef: string | null;
  artifactId: string | null;
}

export interface ServingArtifact {
  format: string;
  r2Prefix: string;
  architecture?: string | null;
}

/** `artifact` is the row's registered artifact, joined under the SAME tenant (so it is owned by construction). */
export async function resolveServing(
  row: ServingInputs,
  artifact: ServingArtifact | null,
  owns: OwnsEvermindRef,
): Promise<{ baseModel: string | null; serving: TenantModelServing }> {
  if (row.artifactId && artifact) {
    if (artifact.format === 'evermind') {
      return { baseModel: `${EVERMIND_VENDOR_PREFIX}${artifact.r2Prefix}`, serving: { kind: 'cloud' } };
    }
    const { architecture } = artifact;
    return {
      baseModel: null,
      serving: { kind: 'local-only', artifactId: row.artifactId, format: artifact.format as ArtifactFormat, ...(architecture ? { architecture } : {}) },
    };
  }
  const trained = row.trainedModelRef?.trim();
  const baseModel = row.baseModel?.trim() || (trained ? `${EVERMIND_VENDOR_PREFIX}${trained}` : null);
  const ref = evermindRefOf(baseModel);
  if (ref !== null && !(await owns(ref))) return { baseModel: null, serving: { kind: 'not-owned' } };
  return { baseModel, serving: { kind: 'cloud' } };
}

/** A cloud call to a model whose weights only run on a device. 422, with a machine-readable code. */
export class LocalOnlyModelError extends StatusError<422> {
  constructor(slug: string, format: string, artifactId: string) {
    super(
      `Model ${slug} is a ${format} model that runs on device (the desktop app, the extension or bfi), not in the cloud.`,
      422,
      { fields: { code: 'model_runs_on_device', format, artifactId } },
    );
    this.name = 'LocalOnlyModelError';
  }
}

/**
 * Throw when a resolved tenant model cannot be served in the cloud: `ModelArchitectureUnsupportedError`
 * for a device-only artifact no device can load either, {@link LocalOnlyModelError} for any other
 * device-only artifact, `OwnModelNotOwnedError` for a legacy row naming weights the tenant does not own.
 */
export function assertCloudServable(tm: { slug: string; serving?: TenantModelServing } | null | undefined): void {
  const serving = tm?.serving;
  if (tm && serving?.kind === 'local-only') assertLocalEngineLoads(tm.slug, serving);
  if (tm && serving?.kind === 'local-only') throw new LocalOnlyModelError(tm.slug, serving.format, serving.artifactId);
  if (tm && serving?.kind === 'not-owned') throw new OwnModelNotOwnedError();
}

/**
 * The ONE builder of an {@link ArtifactBase} from its flat fields — the shape every store of it
 * has: a multipart form, a JSON body, and the `base_*` columns of `model_artifacts` /
 * `model_artifact_uploads`. A registered artifact wins over a Hugging Face repo; neither ⇒ null.
 */
import type { ArtifactBase } from './manifest.js';

export interface ArtifactBaseFields {
  baseArtifactId?: string | null;
  baseHfRepo?: string | null;
  baseRevision?: string | null;
  baseFingerprint?: string | null;
}

const text = (value: string | null | undefined): string => value?.trim() ?? '';

export function artifactBaseOf(fields: ArtifactBaseFields): ArtifactBase | null {
  const revision = text(fields.baseRevision);
  const fingerprint = text(fields.baseFingerprint);
  const artifactId = text(fields.baseArtifactId);
  if (artifactId) return { artifactId, revision, fingerprint };
  const hfRepo = text(fields.baseHfRepo);
  return hfRepo ? { hfRepo, revision, fingerprint } : null;
}

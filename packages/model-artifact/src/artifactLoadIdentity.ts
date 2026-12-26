/**
 * What makes two manifests the SAME model to load: the fields that decide which bytes are read and
 * what they are loaded over, and no others. A host compares a stored manifest to the listing's with
 * it, so a changed base or architecture is never served from an outdated install, while a new
 * licence, eval summary, trace or provenance never costs a download.
 *
 * It also holds the two choices a loader makes from a manifest, so the comparison and the load
 * cannot disagree: which artifact or repo an adapter's base is ({@link adapterBaseRef}) and which
 * file is the model ({@link primaryArtifactFile}). bfi makes the same ones (`base_artifact` in
 * `manifest.rs`, `gguf_in` in `store/tenant.rs`).
 */
import { fileDigestAlg } from './digest.js';
import { artifactFormat, isArtifactFormat } from './formats.js';
import type { ArtifactFile, ArtifactManifest } from './manifest.js';

/** The base refs a manifest or a listing records for an adapter. */
export interface AdapterBaseFields {
  adapterOf?: string | null;
  baseArtifactId?: string | null;
  baseHfRepo?: string | null;
}

/** The base an adapter loads over: a registered artifact, or a Hugging Face repo. */
export type AdapterBaseRef = { artifactId: string } | { hfRepo: string };

/** THE base precedence: `adapterOf`, else the base's artifact, else its Hugging Face repo; null when none is named. */
export function adapterBaseRef({ adapterOf, baseArtifactId, baseHfRepo }: AdapterBaseFields): AdapterBaseRef | null {
  const artifactId = adapterOf ?? baseArtifactId;
  if (artifactId !== undefined && artifactId !== null) return { artifactId };
  return baseHfRepo ? { hfRepo: baseHfRepo } : null;
}

/** The file a single-file format loads: the first listed with the format's extension (any case); undefined for a bundle. */
export function primaryArtifactFile<F extends { path: string }>(format: string, files: readonly F[]): F | undefined {
  const ext = isArtifactFormat(format) ? artifactFormat(format).ext : null;
  return ext ? files.find((file) => file.path.toLowerCase().endsWith(ext)) : undefined;
}

const byPath = (a: ArtifactFile, b: ArtifactFile): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

/** What an adapter is loaded over; a repo name is matched in any case, as every base lookup matches it. */
function adapterBaseIdentity({ adapterOf, base }: ArtifactManifest): unknown[] {
  const ref = adapterBaseRef({ adapterOf, baseArtifactId: base?.artifactId, baseHfRepo: base?.hfRepo });
  const named = ref && ('artifactId' in ref ? ['artifact', ref.artifactId] : ['hf', ref.hfRepo.toLowerCase()]);
  return [named, base?.revision ?? null, base?.fingerprint ?? null];
}

/**
 * The load-relevant identity of a VALID manifest, as a string: equal strings load the same model.
 * It covers the artifact, its owner, format and architecture (compared exactly, as the engine
 * compares it), every file's path, size and digest whatever the listing order, and
 *  - for an adapter, its base ({@link adapterBaseRef}) with the revision and fingerprint it was
 *    trained on. Its weights are chosen by name, so the order of its files says nothing;
 *  - for any other format, its primary file, which the order does choose. Its base is provenance.
 */
export function artifactLoadIdentity(manifest: ArtifactManifest): string {
  const { id, tenantId, format, architecture, files } = manifest;
  const loads = format === 'lora-adapter' ? adapterBaseIdentity(manifest) : [primaryArtifactFile(format, files)?.path ?? null];
  const listed = [...files].sort(byPath).map((file) => [file.path, file.bytes, file.sha256, fileDigestAlg(file)]);
  return JSON.stringify([id, tenantId, format, architecture, loads, listed]);
}

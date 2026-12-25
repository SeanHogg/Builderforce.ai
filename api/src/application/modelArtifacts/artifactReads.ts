/**
 * Reads of a tenant's model artifacts (docs/specs/own-model.md §4): the list, one manifest and
 * one file's bytes. List and manifest go through the canonical read-through cache, versioned
 * per tenant; `storeArtifact` / `discardArtifact` bump the version. A file is streamed from the
 * blob store and never cached (weights are far past a KV value); the record its path is checked
 * against is the manifest read's, so downloading a 64-file bundle reads the row once.
 *
 * Every read is tenant-scoped: another tenant's id reads as absent, never as forbidden.
 */
import { fileDigestAlg, manifestWithTrace, type ArtifactDigestAlg, type ArtifactManifest } from '@builderforce/model-artifact';
import { getCacheVersion, getOrSetCached, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import type { Env } from '../../env';
import type { ArtifactBlob, ArtifactBlobStore, ArtifactRecord, ArtifactRepository } from './artifactRepository';
import { artifactFileKey, normaliseArtifactPath } from './artifactLayout';
import { promotedArtifactIds, type BatchPromotionEvals } from './artifactPromotion';

const LIST_LIMIT = 200;

export function artifactsVersionKey(tenantId: number): string {
  return `model_artifacts:${tenantId}`;
}

/** The public view of an artifact (no storage internals beyond what a client downloads by). */
export function artifactView(a: ArtifactRecord) {
  return {
    id: a.id,
    format: a.format,
    architecture: a.architecture,
    baseArtifactId: a.baseArtifactId,
    baseHfRepo: a.baseHfRepo,
    adapterOf: a.adapterOf,
    license: a.license,
    sourceJobId: a.sourceJobId,
    sourceDatasetId: a.sourceDatasetId,
    traceId: a.traceId,
    // An artifact stored before manifests carried their trace gets its row's, so the manifest a
    // host writes as `manifest.json` still names the journey.
    manifest: manifestWithTrace(a.manifest, a.traceId),
    createdAt: a.createdAt,
  };
}

export type ArtifactView = ReturnType<typeof artifactView>;

/** A listed artifact: its view plus the latest promotion verdict (`promotedArtifactIds`). */
export type ArtifactListItem = ArtifactView & { promoted: boolean };

/**
 * The tenant's artifacts, each with `promoted` — THE verdict the router reads
 * (`promotedArtifactIds`, the same batched verdict `tenantRoutingCatalog` uses),
 * computed with ONE eval query inside the cached loader;
 * a new eval moves no version token, so the 120 s TTL bounds how long a fresh verdict waits
 * (the same bound the routing rows have). A caller without the eval reader lists every
 * artifact as unpromoted.
 */
export async function listArtifacts(
  cache: Env,
  repo: ArtifactRepository,
  tenantId: number,
  evals?: BatchPromotionEvals,
): Promise<ArtifactListItem[]> {
  const version = await getCacheVersion(cache, artifactsVersionKey(tenantId));
  return getOrSetCached(
    cache,
    `model_artifacts:list:${tenantId}:p:v:${version}`,
    async () => {
      const records = await repo.listForTenant(tenantId, LIST_LIMIT);
      // ONE eval query for the whole page, not one per artifact.
      const promoted = evals
        ? await promotedArtifactIds(evals, tenantId, records.map((a) => ({ id: a.id, datasetId: a.sourceDatasetId })))
        : new Set<string>();
      return records.map((a) => ({ ...artifactView(a), promoted: promoted.has(a.id) }));
    },
    { kvTtlSeconds: 120 },
  );
}

/** One artifact's record, read-through cached: the ONE cached row the manifest and file reads share. */
async function cachedArtifact(cache: CacheEnv, repo: Pick<ArtifactRepository, 'findById'>, tenantId: number, id: string): Promise<ArtifactRecord | null> {
  const version = await getCacheVersion(cache, artifactsVersionKey(tenantId));
  return getOrSetCached(cache, `model_artifacts:record:${tenantId}:${id}:v:${version}`, () => repo.findById(tenantId, id), { kvTtlSeconds: 300 });
}

export async function getArtifact(cache: Env, repo: ArtifactRepository, tenantId: number, id: string): Promise<ArtifactView | null> {
  const artifact = await cachedArtifact(cache, repo, tenantId, id);
  return artifact ? artifactView(artifact) : null;
}

export type ArtifactFileRead =
  | { ok: true; blob: ArtifactBlob; path: string; sha256: string; digestAlg: ArtifactDigestAlg }
  | { ok: false; code: 'not_found' | 'invalid_path' };

/**
 * One file of an artifact. Only a path the manifest lists is served, so a request can never
 * reach another key under (or beside) the prefix.
 */
export async function readArtifactFile(
  deps: { repo: ArtifactRepository; blobs: ArtifactBlobStore; cache?: CacheEnv },
  tenantId: number,
  id: string,
  rawPath: string,
): Promise<ArtifactFileRead> {
  const path = normaliseArtifactPath(rawPath);
  if (!path) return { ok: false, code: 'invalid_path' };
  const artifact = await (deps.cache ? cachedArtifact(deps.cache, deps.repo, tenantId, id) : deps.repo.findById(tenantId, id));
  const entry = artifact ? manifestFile(artifact.manifest, path) : null;
  if (!artifact || !entry) return { ok: false, code: 'not_found' };
  const blob = await deps.blobs.get(artifactFileKey(artifact.r2Prefix, path));
  if (!blob) return { ok: false, code: 'not_found' };
  return { ok: true, blob, path, sha256: entry.sha256 ?? '', digestAlg: fileDigestAlg(entry) };
}

function manifestFile(manifest: ArtifactManifest, path: string): ArtifactManifest['files'][number] | null {
  return manifest.files.find((f) => f.path === path) ?? null;
}

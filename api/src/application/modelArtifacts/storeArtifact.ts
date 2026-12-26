/**
 * storeArtifact — a model artifact of any format whose bytes are ALL in this request
 * (docs/specs/own-model.md §4, Artifact upload): Studio publish, `POST /api/models/artifacts`
 * (a multipart form, or a notebook's job token) and the browser trainer's job upload.
 *
 * It is the small-upload door of the ONE registration path, {@link intakeArtifact}: validate
 * (the header is the whole file) → digest each file (sha256) → put each under
 * `models/<tenantId>/<artifactId>/<path>` → insert the `model_artifacts` row → bump the cache →
 * ONE `own_model.artifact` span. A large file goes through the chunked door instead
 * (`chunkedUpload/`), which reaches the same path with its bytes already in R2.
 *
 * Atomic from the caller's view: a validation failure writes nothing, and a failed write or
 * insert removes whatever files it had already put. An artifact is immutable once stored;
 * {@link discardArtifact} exists only to compensate a publish whose later step (a quality gate)
 * refused it.
 */
import { storeWithClaim } from './smallUpload';
import { sha256HexBytes } from '../../domain/shared/hash';
import { bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import type { ArtifactBlobStore, ArtifactRecord } from './artifactRepository';
import { artifactContentType, artifactFileKey } from './artifactLayout';
import { artifactsVersionKey } from './artifactReads';
import { fanOutFiles } from './fileFanOut';
import {
  removeArtifactFiles,
  type ArtifactDescription,
  type ArtifactWriter,
  type StoreArtifactDeps,
  type StoreArtifactResult,
} from './artifactIntake';
import { SINGLE_REQUEST_FILE_MAX_BYTES, type ArtifactHeaderFile, type ArtifactUploadFile } from './validateArtifactFiles';

export type { StoreArtifactDeps, StoreArtifactFailureCode, StoreArtifactResult } from './artifactIntake';

export interface StoreArtifactInput extends ArtifactDescription {
  files: readonly ArtifactUploadFile[];
}

type InMemoryFile = ArtifactHeaderFile & { data: Uint8Array };

/** Digest every file, then put each one; the keys are recorded as they are written. */
function inMemoryWriter(blobs: ArtifactBlobStore): ArtifactWriter<InMemoryFile> {
  return {
    async write(r2Prefix, files, written, timing, clock) {
      let t = clock();
      const digested = await Promise.all(files.map(async (f) => ({ path: f.path, sha256: await sha256HexBytes(f.data), bytes: f.data.byteLength })));
      timing.digestMs = clock() - t;
      t = clock();
      try {
        await fanOutFiles(files, async (f) => {
          const key = artifactFileKey(r2Prefix, f.path);
          await blobs.put(key, f.data, artifactContentType(f.contentType));
          written.push(key);
        });
      } finally {
        timing.uploadMs = clock() - t;
      }
      return digested;
    },
  };
}

export async function storeArtifact(deps: StoreArtifactDeps, input: StoreArtifactInput): Promise<StoreArtifactResult> {
  const files: InMemoryFile[] = input.files.map((f) => ({ path: f.path, header: f.bytes, size: f.bytes.byteLength, contentType: f.contentType ?? null, data: f.bytes }));
  return storeWithClaim(
    deps,
    { ...input, files, maxFileBytes: SINGLE_REQUEST_FILE_MAX_BYTES, readHeader: async (f) => f.header },
    inMemoryWriter(deps.blobs),
  );
}

/** Remove a just-stored artifact (row + files) whose publish a later step refused. */
export async function discardArtifact(deps: Pick<StoreArtifactDeps, 'repo' | 'blobs' | 'cache'>, artifact: ArtifactRecord): Promise<void> {
  await deps.repo.delete(artifact.tenantId, artifact.id);
  await removeArtifactFiles(deps.blobs, artifact.manifest.files.map((f) => artifactFileKey(artifact.r2Prefix, f.path)));
  if (deps.cache) await bumpCacheVersion(deps.cache, artifactsVersionKey(artifact.tenantId));
}

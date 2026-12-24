/**
 * The HTTP vocabulary every artifact route shares (the format enum, the not-configured answer) and
 * the answers every artifact upload door shares (`modelArtifactRoutes` for a small upload,
 * `artifactUploadRoutes` for a chunked one), so a stored artifact and a refused one read the
 * same whichever door the bytes came through.
 */
import type { Context } from 'hono';
import { ARTIFACT_FORMATS, TRAIN_METHODS, artifactDigest, type ArtifactFormat, type TrainMethod } from '@builderforce/model-artifact';
import type { Env, HonoEnv } from '../../env';
import { InternalError } from '../../domain/shared/errors';
import type { ArtifactRecord, ArtifactRepository } from '../../application/modelArtifacts/artifactRepository';
import type { StoreArtifactResult } from '../../application/modelArtifacts/storeArtifact';
import { sha256Bytes } from '../../domain/shared/hash';
import { getArtifact } from '../../application/modelArtifacts/artifactReads';

/** Every registry format id, as a zod enum takes them — the ONE list every artifact / training route validates `format` with. */
export const ARTIFACT_FORMAT_IDS = ARTIFACT_FORMATS.map((f) => f.id) as [ArtifactFormat, ...ArtifactFormat[]];

/** Every registry train method id, as a zod enum takes them — the ONE list the training and dataset-build routes validate `method` with. */
export const TRAIN_METHOD_IDS = TRAIN_METHODS.map((m) => m.id) as [TrainMethod, ...TrainMethod[]];

/**
 * The ONE 503 body of an Own Model route (artifact, training, dataset build, agent model
 * registration) when its R2 storage is not bound.
 */
export const ARTIFACT_STORAGE_NOT_CONFIGURED = { error: 'R2 artifact storage not configured' } as const;

export function storeFailure(c: Context<HonoEnv>, result: Extract<StoreArtifactResult, { ok: false }>) {
  if (result.code === 'storage_failed') throw new InternalError('The artifact could not be stored');
  return c.json({ error: result.reason, code: result.code, traceId: result.traceId, ...(result.path ? { path: result.path } : {}) }, 400);
}

/** The 201 of an upload: the artifact view, plus the digest a client eval must name (`EvalSummary.artifactDigest`). */
export async function artifactCreated(c: Context<HonoEnv>, repo: ArtifactRepository, tenantId: number, artifact: ArtifactRecord) {
  const view = await getArtifact(c.env as Env, repo, tenantId, artifact.id);
  return c.json({ artifact: view, artifactDigest: await artifactDigest(artifact.manifest, sha256Bytes) }, 201);
}

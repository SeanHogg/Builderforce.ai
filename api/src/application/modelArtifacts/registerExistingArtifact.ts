/**
 * registerExistingArtifact — give files ALREADY in R2 their `model_artifacts` row
 * (docs/specs/own-model.md §3). `storeArtifact` is the way new bytes enter storage; this is the
 * way bytes another writer put there join the registry, without copying them: Project
 * Evermind's per-version folder (`evermind/project/<tenant>/<project>/v<n>`), written by its
 * learning loop on every merge.
 *
 * It reads each file back, checks it with the format's registry validator and digests it, so
 * the manifest is as honest as an upload's. Idempotent by prefix: a second call for the same
 * prefix returns the existing row, also when the two run at once. Emits ONE `own_model.artifact` span
 * (§4a) per row it creates, and per typed failure.
 */
import { startStage, type ArtifactFile, type ArtifactFormat } from '@builderforce/model-artifact';
import { sha256HexBytes } from '../../domain/shared/hash';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import type { ArtifactBlobStore, ArtifactRecord, ArtifactRepository } from './artifactRepository';
import { artifactFileKey, isForeignArtifactPrefix } from './artifactLayout';
import { insertArtifactRecord } from './artifactIntake';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';
import { storedArchitecture, validateArtifactFiles, type ArtifactUploadFile } from './validateArtifactFiles';

export interface RegisterExistingArtifactDeps {
  repo: Pick<ArtifactRepository, 'findByPrefix' | 'insert'>;
  blobs: Pick<ArtifactBlobStore, 'get'>;
  cache?: CacheEnv;
  spans?: OwnModelSpanSink;
  newId?: () => string;
  clock?: () => number;
}

export interface RegisterExistingArtifactInput {
  tenantId: number;
  format: ArtifactFormat;
  r2Prefix: string;
  /** The files under the prefix that make up the artifact. */
  paths: readonly string[];
  architecture?: string | null;
  license?: string | null;
  traceId?: string | null;
}

export type RegisterExistingArtifactResult =
  | { ok: true; artifact: ArtifactRecord; created: boolean }
  | { ok: false; code: 'missing_file' | 'invalid_files'; reason: string };

async function readAll(body: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(body).arrayBuffer());
}

export async function registerExistingArtifact(deps: RegisterExistingArtifactDeps, input: RegisterExistingArtifactInput): Promise<RegisterExistingArtifactResult> {
  const existing = await deps.repo.findByPrefix(input.tenantId, input.r2Prefix);
  if (existing) return { ok: true, artifact: existing, created: false };

  const clock = deps.clock ?? wallClock;
  const traceId = input.traceId?.trim() || newOwnModelTraceId();
  const timer = startStage('artifact', traceId, clock);
  const metrics = { format: input.format, files: input.paths.length, bytes: 0, validateMs: 0, digestMs: 0, uploadMs: 0 };
  const fail = async (code: 'missing_file' | 'invalid_files', reason: string): Promise<RegisterExistingArtifactResult> => {
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics, `${code}: ${reason}`));
    return { ok: false, code, reason };
  };

  // The prefix is unique per tenant only, so the database would take a second tenant's row over these files.
  if (isForeignArtifactPrefix(input.tenantId, input.r2Prefix)) return fail('missing_file', `${input.r2Prefix} is not in this tenant's storage`);

  const files: ArtifactUploadFile[] = [];
  for (const path of input.paths) {
    const blob = await deps.blobs.get(artifactFileKey(input.r2Prefix, path));
    if (!blob) return fail('missing_file', `${input.r2Prefix}/${path} is not in storage`);
    files.push({ path, bytes: await readAll(blob.body), contentType: blob.contentType });
  }
  metrics.bytes = files.reduce((n, f) => n + f.bytes.byteLength, 0);

  let t = clock();
  const verdict = validateArtifactFiles(input.format, files);
  metrics.validateMs = clock() - t;
  if (!verdict.ok) return fail('invalid_files', verdict.reason);

  t = clock();
  const digested: ArtifactFile[] = await Promise.all(
    verdict.files.map(async (f) => ({ path: f.path, sha256: await sha256HexBytes(f.bytes), bytes: f.bytes.byteLength })),
  );
  metrics.digestMs = clock() - t;

  // The same manifest + row + cache bump as an upload (artifactIntake), over the existing prefix.
  const id = (deps.newId ?? (() => crypto.randomUUID()))();
  const artifact = await insertArtifactRecord(deps, {
    id,
    tenantId: input.tenantId,
    format: input.format,
    r2Prefix: input.r2Prefix,
    files: digested,
    architecture: storedArchitecture(verdict.architecture, input.architecture),
    license: input.license ?? null,
    traceId,
  });
  // Another caller of this tenant registered the prefix since the read above: the row is theirs, and so is its span.
  if (artifact.id !== id) return { ok: true, artifact, created: false };
  await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics));
  return { ok: true, artifact, created: true };
}

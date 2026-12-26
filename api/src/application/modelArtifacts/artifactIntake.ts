/**
 * intakeArtifact — the ONE registration path a model artifact's bytes take into the registry
 * (docs/specs/own-model.md §4, Artifact upload). Both upload doors end here:
 *
 *   - `storeArtifact`: a small upload, every byte in this request (the multipart form, the
 *     Studio publish, the browser trainer);
 *   - `completeUpload` (chunkedUpload/): a large upload whose bytes are already in R2 as one
 *     multipart upload per file.
 *
 * The steps, the same for both:
 *
 *   1. validate each file's header and declared size with the format's registry validator
 *      (`validateArtifactHeadersLazily`): it asks the door's `readHeader` for one file
 *      after another (a door may read a bounded few ahead) — nothing is registered yet;
 *   2. an adapter or a fine-tune may only point at an artifact this tenant owns;
 *   3. the door's {@link ArtifactWriter} puts (or finalises) the bytes under
 *      `models/<tenantId>/<artifactId>/<path>` and digests each file;
 *   4. {@link insertArtifactRecord}: the manifest, the `model_artifacts` row, the list-cache bump;
 *   5. ONE `own_model.artifact` span (§4a), on failure too, with `error` set.
 *
 * Atomic from the caller's view: a refusal writes nothing, and a failed write or an insert the database
 * refused removes every key the writer handed over (the chunked door removes its own, once its session
 * is retired). An insert that failed any other way may have committed, or may yet: its row is looked up,
 * and found, it is the success it was. Not found ({@link RegistrationUnknownError}), the files are kept
 * and reported, because no row now does not prove there will be none (`artifactRegistration.ts`).
 * The result is typed, never a thrown string.
 */
import {
  manifestWithTrace,
  startStage,
  type ArtifactBase,
  type ArtifactFile,
  type ArtifactFormat,
  type ArtifactManifest,
  type ArtifactProvenance,
} from '@builderforce/model-artifact';
import { bumpCacheVersionSafe, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { ArtifactBlobStore, ArtifactRecord, ArtifactRepository } from './artifactRepository';
import { artifactR2Prefix } from './artifactLayout';
import { RegistrationUnknownError, insertOrFind } from './artifactRegistration';
import { artifactsVersionKey } from './artifactReads';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';
import {
  storedArchitecture,
  validateArtifactHeadersLazily,
  type ArtifactHeaderReader,
  type ArtifactHeadersVerdict,
  type ArtifactSizedFile,
} from './validateArtifactFiles';

export interface StoreArtifactDeps {
  uploads?: Pick<import('./chunkedUpload/uploadSessionPorts').ChunkedUploadDeps, 'sessions' | 'multipart'>;
  repo: ArtifactRepository;
  blobs: ArtifactBlobStore;
  /** For the list/manifest read-through cache; absent in unit tests. */
  cache?: CacheEnv;
  /** Where the stage span goes; absent = not recorded. */
  spans?: OwnModelSpanSink;
  /** Injected for tests; default crypto.randomUUID / Date.now. */
  newId?: () => string;
  clock?: () => number;
}

/** What an artifact is registered AS — everything but its bytes. */
export interface ArtifactDescription {
  tenantId: number;
  format: ArtifactFormat;
  createdBy?: string | null;
  /** What the caller declares; a GGUF's own header wins over it ({@link storedArchitecture}). */
  architecture?: string | null;
  base?: ArtifactBase | null;
  adapterOf?: string | null;
  license?: string | null;
  provenance?: ArtifactProvenance | null;
  /** The journey this artifact belongs to (copied from the dataset / job); minted when absent. */
  traceId?: string | null;
}

export interface ArtifactIntakeInput<F extends ArtifactSizedFile> extends ArtifactDescription {
  files: readonly F[];
  /** One file's kept header, asked for one file after another; the door bounds what it reads ahead. */
  readHeader: ArtifactHeaderReader<F>;
  /** The per-file size limit of this door. */
  maxFileBytes: number;
  /** The artifact id, when the door chose it up front (a chunked upload's keys already name it). */
  id?: string;
}

export type StoreArtifactFailureCode = 'invalid_files' | 'invalid_reference' | 'storage_failed';

export type StoreArtifactResult =
  | { ok: true; artifact: ArtifactRecord }
  | { ok: false; code: StoreArtifactFailureCode; reason: string; path?: string; traceId: string };

/** What the writer measured, for the span. */
export interface ArtifactWriteTiming {
  digestMs: number;
  uploadMs: number;
}

/**
 * How a door's bytes reach R2. `write` returns each file's manifest entry (path, sha256, bytes);
 * it pushes every key it has written onto `written` AS IT GOES, so a later failure can remove
 * exactly those, and THROWS on failure, once nothing of it is still in flight. A door whose keys
 * another request may be registering pushes none, and removes them itself when that is safe.
 */
export interface ArtifactWriter<F extends ArtifactSizedFile> {
  write(r2Prefix: string, files: readonly F[], written: string[], timing: ArtifactWriteTiming, clock: () => number): Promise<ArtifactFile[]>;
}

const SOURCE = 'modelArtifacts.intakeArtifact';

/** The intake's ports: a door may bind its own `insert` (the chunked door's is fenced on its session). */
export type ArtifactIntakeDeps = Omit<StoreArtifactDeps, 'repo'> & { repo: Pick<ArtifactRepository, 'findById' | 'findByPrefix' | 'insert'> };

export async function intakeArtifact<F extends ArtifactSizedFile>(
  deps: ArtifactIntakeDeps,
  input: ArtifactIntakeInput<F>,
  writer: ArtifactWriter<F>,
): Promise<StoreArtifactResult> {
  const clock = deps.clock ?? wallClock;
  const traceId = input.traceId?.trim() || newOwnModelTraceId();
  const timer = startStage('artifact', traceId, clock);
  const metrics = {
    format: input.format,
    files: input.files.length,
    bytes: input.files.reduce((n, f) => n + f.size, 0),
    validateMs: 0,
    digestMs: 0,
    uploadMs: 0,
  };
  const fail = async (code: StoreArtifactFailureCode, reason: string, path?: string): Promise<StoreArtifactResult> => {
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics, `${code}: ${reason}`));
    return { ok: false, code, reason, ...(path ? { path } : {}), traceId };
  };

  const t = clock();
  let verdict: ArtifactHeadersVerdict<F>;
  try {
    verdict = await validateArtifactHeadersLazily(input.format, input.files, input.maxFileBytes, input.readHeader);
  } catch (err) {
    // A header that could not be READ (the store failed) is not a verdict on the files.
    metrics.validateMs = clock() - t;
    reportCaughtError(err, { source: SOURCE, operation: 'readHeader', context: { tenantId: input.tenantId, format: input.format } });
    return fail('storage_failed', 'the file headers could not be read');
  }
  const refs = verdict.ok ? await checkReferences(deps.repo, input) : null;
  metrics.validateMs = clock() - t;
  if (!verdict.ok) return fail('invalid_files', verdict.reason, verdict.path);
  if (refs && !refs.ok) return fail(refs.code, refs.reason);

  const id = input.id ?? (deps.newId ?? (() => crypto.randomUUID()))();
  const r2Prefix = artifactR2Prefix(input.tenantId, id);
  const written: string[] = [];
  const timing: ArtifactWriteTiming = { digestMs: 0, uploadMs: 0 };
  try {
    const files = await writer.write(r2Prefix, verdict.files, written, timing, clock);
    Object.assign(metrics, timing);
    const artifact = await insertArtifactRecord(deps, {
      ...input,
      id,
      r2Prefix,
      files,
      architecture: storedArchitecture(verdict.architecture, input.architecture),
      traceId,
    });
    await emitOwnModelSpan(deps.spans, input.tenantId, timer.finish(metrics));
    return { ok: true, artifact };
  } catch (err) {
    Object.assign(metrics, timing);
    const kept = err instanceof RegistrationUnknownError ? written.length : 0;
    if (!kept) await removeArtifactFiles(deps.blobs, written);
    reportCaughtError(err, { source: SOURCE, operation: 'store', context: { tenantId: input.tenantId, format: input.format, ...(kept ? { r2Prefix, filesKept: kept } : {}) } });
    return fail('storage_failed', 'the artifact could not be stored');
  }
}

type ReferenceCheck = { ok: true } | { ok: false; code: 'invalid_reference' | 'storage_failed'; reason: string };

/**
 * Step 2: `adapterOf` and `base.artifactId` must each name an artifact this tenant owns. A
 * lookup that THROWS is reported and refused as `storage_failed`, so the caller still emits
 * its span and answers a typed result.
 */
export async function checkReferences(
  repo: Pick<ArtifactRepository, 'findById'>,
  input: Pick<ArtifactDescription, 'tenantId' | 'adapterOf' | 'base'>,
): Promise<ReferenceCheck> {
  for (const ref of [input.adapterOf, input.base?.artifactId]) {
    if (!ref) continue;
    try {
      if (!(await repo.findById(input.tenantId, ref))) return { ok: false, code: 'invalid_reference', reason: `artifact ${ref} not found` };
    } catch (err) {
      reportCaughtError(err, { source: SOURCE, operation: 'checkReference', context: { tenantId: input.tenantId } });
      return { ok: false, code: 'storage_failed', reason: 'the referenced artifact could not be looked up' };
    }
  }
  return { ok: true };
}

/** A registration whose bytes are in R2 and digested. */
export interface ArtifactRegistration extends ArtifactDescription {
  id: string;
  r2Prefix: string;
  files: ArtifactFile[];
  architecture: string;
  traceId: string;
}

/** The manifest, the `model_artifacts` row and the list-cache bump. THROWS when the row is not known to exist ({@link insertOrFind}). */
export async function insertArtifactRecord(
  deps: { repo: Pick<ArtifactRepository, 'findByPrefix' | 'insert'>; cache?: CacheEnv },
  reg: ArtifactRegistration,
): Promise<ArtifactRecord> {
  // The journey trace rides IN the manifest, so a host that rebuilds the artifact's row from its
  // stored `manifest.json` records its download and serve spans on the same journey.
  const manifest: ArtifactManifest = manifestWithTrace(
    {
      id: reg.id,
      tenantId: reg.tenantId,
      format: reg.format,
      architecture: reg.architecture,
      ...(reg.base ? { base: reg.base } : {}),
      ...(reg.adapterOf ? { adapterOf: reg.adapterOf } : {}),
      files: reg.files,
      license: reg.license?.trim() || '',
      provenance: reg.provenance ?? {},
    },
    reg.traceId,
  );
  const artifact = await insertOrFind(deps.repo, {
    id: reg.id,
    tenantId: reg.tenantId,
    format: reg.format,
    architecture: reg.architecture || null,
    baseArtifactId: reg.base?.artifactId ?? null,
    baseHfRepo: reg.base?.hfRepo ?? null,
    baseRevision: reg.base?.revision ?? null,
    baseFingerprint: reg.base?.fingerprint ?? null,
    adapterOf: reg.adapterOf ?? null,
    r2Prefix: reg.r2Prefix,
    manifest,
    license: manifest.license || null,
    sourceJobId: reg.provenance?.jobId ?? null,
    sourceDatasetId: reg.provenance?.datasetId ?? null,
    datasetDigest: reg.provenance?.datasetDigest ?? null,
    traceId: reg.traceId,
    createdBy: reg.createdBy ?? null,
  });
  // The row is committed: a cache that cannot be bumped is reported, never thrown, or the caller would remove
  // a registered artifact's files. The cached list is then stale until its TTL.
  if (deps.cache) await bumpCacheVersionSafe(deps.cache, artifactsVersionKey(reg.tenantId), 'registerArtifact', { tenantId: reg.tenantId, artifactId: artifact.id });
  return artifact;
}

/** Remove stored files. A failure is reported, never thrown: false, and the files may still be there. */
export async function removeArtifactFiles(blobs: Pick<ArtifactBlobStore, 'delete'>, keys: readonly string[]): Promise<boolean> {
  if (keys.length === 0) return true;
  try {
    await blobs.delete(keys);
    return true;
  } catch (err) {
    reportCaughtError(err, { source: SOURCE, operation: 'removeFiles', context: { keys: keys.length }, level: 'warning' });
    return false;
  }
}

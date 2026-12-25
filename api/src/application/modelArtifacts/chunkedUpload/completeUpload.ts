/**
 * completeUpload — finish a chunked artifact upload
 * (`POST /api/models/artifacts/uploads/:uploadId/complete`) through the SAME registration path
 * as a small upload, `intakeArtifact`: header validation by the one validator → the tenant's
 * references → the bytes → the `model_artifacts` row → the cache bump → ONE `own_model.artifact`
 * span. Only the writer differs: the bytes are already in R2, so it completes each file's
 * multipart upload instead of putting them.
 *
 *   0. the complete is CLAIMED atomically (`claimComplete`, migration 1426) before anything else:
 *      of two concurrent completes exactly one proceeds; the other gets `upload_completing` (409)
 *      and touches nothing — it never runs the compensation that would delete the winner's bytes.
 *      The claim is released on every exit that leaves the session (a retryable refusal or a
 *      throw), and only while it is still this claim; a claim older than `COMPLETE_CLAIM_STALE_MS`
 *      (a crashed complete) is reclaimable. The claim is stamped with the injected clock (`deps.now`).
 *      A holder whose stale claim WAS retaken is fenced out: the claim is re-checked before any file is
 *      completed (`holdsClaim`), the artifact row is inserted by the statement that consumes the session
 *      under it (`registerArtifact`), and every drop starts under it (`retire`), so the original holder
 *      stops with `upload_completing` and never registers or deletes;
 *   1. every part 1..k of every file is present and the sizes add up to the declared bytes —
 *      otherwise `incomplete_upload` and the upload stays open so the client can send the rest.
 *      R2's `InvalidPart` at the first file's multipart complete (a listed part is not the stored
 *      one) is the same retryable `incomplete_upload`: nothing is aborted, the claim is released;
 *      Each file's header (part 1) is read for the intake's validator a bounded few at a time
 *      (`headerReadAhead`), keeping only the cross-file summary;
 *   2. a job token's upload takes the job's base, provenance and trace (`resolveJobArtifact`),
 *      never what was declared, and its primary output becomes the job's `output_artifact_id`;
 *   3. a refusal (bad magic, a reference the tenant does not own, a failed write) drops the session
 *      (`dropSession`): every multipart upload is aborted and every object deleted, also one R2 finished
 *      while its complete answered an error. Nothing of it remains.
 *
 * DIGEST. A file's manifest digest is `sha256-parts-32MiB` (`ArtifactFile.digestAlg`): sha256 over
 * the ordered raw digests of its fixed 32 MiB parts (`compositePartDigest`, the package), computed
 * here in O(parts) from the per-part sha256s `uploadPart` took while streaming each part to R2. No
 * read-back of the completed object. Every refusal that does not reach the intake emits its own
 * span (`chunkedFailureSpan`).
 */
import { compositePartDigest, type ArtifactFile } from '@builderforce/model-artifact';
import { sha256Bytes } from '../../../domain/shared/hash';
import { recordJobArtifact, resolveJobArtifact, type JobArtifactTarget } from '../../training/storeJobArtifact';
import type { ArtifactRecord, ArtifactUploadedPart } from '../artifactRepository';
import { intakeArtifact, type ArtifactIntakeDeps, type ArtifactWriter, type StoreArtifactResult } from '../artifactIntake';
import { fanOutFiles } from '../fileFanOut';
import type { ArtifactSizedFile } from '../validateArtifactFiles';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { dropSession } from './abortUpload';
import { CHUNKED_FILE_MAX_BYTES, claimStaleBefore, findOwnedSession, isInvalidPartError, partCount } from './chunkedUploadPolicy';
import { chunkedFailureSpan, orphanUploadTrace } from './chunkedUploadSpans';
import { headerReadAhead } from './headerReadAhead';
import type { ChunkedUploadDeps, UploadCaller, UploadPartRecord, UploadSessionFile, UploadSessionRecord, UploadSessionRepository } from './uploadSessionPorts';

export type CompleteUploadResult =
  | { ok: true; artifact: ArtifactRecord; uploadId: string }
  | { ok: false; code: 'upload_not_found'; reason: string }
  | { ok: false; code: 'upload_completing'; reason: string }
  | { ok: false; code: 'incomplete_upload'; reason: string; path?: string }
  | { ok: false; code: 'job_not_found'; reason: string }
  | { ok: false; code: 'format_not_produced'; reason: string }
  | Extract<StoreArtifactResult, { ok: false }>;

/** A file whose parts are all present; its header is read when the validator nears it (`headerReadAhead`). */
type AssembledFile = ArtifactSizedFile & { file: UploadSessionFile; parts: ArtifactUploadedPart[]; partSha256: string[] };
type Assembly<F> = { ok: true; files: F[] } | { ok: false; reason: string; path: string };

/** Every part 1..k of every file, sizes adding up. */
export function assembleParts(session: UploadSessionRecord, parts: readonly UploadPartRecord[]): Assembly<AssembledFile> {
  const files: AssembledFile[] = [];
  // One pass over the parts: a 256 GiB file has 8 192 of them.
  const byPath = new Map<string, UploadPartRecord[]>();
  for (const part of parts) {
    const held = byPath.get(part.path);
    if (held) held.push(part);
    else byPath.set(part.path, [part]);
  }
  for (const file of session.files) {
    const mine = (byPath.get(file.path) ?? []).sort((a, b) => a.partNumber - b.partNumber);
    const present = new Set(mine.map((p) => p.partNumber));
    const k = partCount(file.bytes);
    const missing: number[] = [];
    for (let n = 1; n <= k; n++) if (!present.has(n)) missing.push(n);
    if (missing.length > 0) return { ok: false, reason: `${file.path} is missing part ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', ...' : ''} of ${k}`, path: file.path };
    if (mine.length !== k) return { ok: false, reason: `${file.path} has parts beyond its declared ${k}`, path: file.path };
    const received = mine.reduce((n, p) => n + p.bytes, 0);
    if (received !== file.bytes) return { ok: false, reason: `${file.path} received ${received} of its declared ${file.bytes} bytes`, path: file.path };
    files.push({
      path: file.path,
      size: file.bytes,
      contentType: file.contentType,
      file,
      parts: mine.map((p) => ({ partNumber: p.partNumber, etag: p.etag })),
      partSha256: mine.map((p) => p.sha256),
    });
  }
  return { ok: true, files };
}

/**
 * Set by the writer when R2 refused a file's complete as `InvalidPart` BEFORE any file was
 * completed: nothing of the upload is consumed, so the client may re-send the part and retry.
 * (Once an earlier file completed, its multipart upload is spent: that failure is terminal like
 * any other, and the drop removes the file.)
 */
type RetryablePart = { path: string } | null;

/**
 * Completes each file's multipart upload; its digest is composed from the parts' (see DIGEST above).
 * The FIRST file completes alone, because only its refusal is retryable ({@link RetryablePart}: nothing
 * else may have been consumed); the rest then complete a few at a time. It hands the intake no key to
 * remove: only a holder that retired the session may delete its objects (`dropSession`).
 */
function multipartWriter(multipart: ChunkedUploadDeps['multipart'], retryable: { part: RetryablePart }): ArtifactWriter<AssembledFile> {
  return {
    async write(_r2Prefix, files, _written, timing, clock) {
      const complete = (f: AssembledFile): Promise<void> => multipart.complete(f.file.key, f.file.multipartUploadId, f.parts);
      let t = clock();
      try {
        await complete(files[0]!).catch((err: unknown) => {
          if (isInvalidPartError(err)) retryable.part = { path: files[0]!.path };
          throw err;
        });
        await fanOutFiles(files.slice(1), complete);
      } finally {
        timing.uploadMs = clock() - t;
      }
      t = clock();
      try {
        return await Promise.all(files.map(async (f): Promise<ArtifactFile> => (
          { path: f.path, sha256: await compositePartDigest(f.partSha256, sha256Bytes), bytes: f.size, digestAlg: 'sha256-parts-32MiB' }
        )));
      } finally {
        timing.digestMs = clock() - t;
      }
    },
  };
}

/**
 * The intake's repository for one claimed upload: its `insert` registers the artifact AND consumes the
 * session in one statement, only under `claimedAt`. When that answers no artifact, or an error, the
 * artifact is looked up by its prefix (this upload's alone): one found was registered from this
 * upload by a statement whose answer was lost, so the complete succeeds with it. Otherwise a retaken
 * claim sets `claim.lost`, and both throw, so the intake records the attempt as failed.
 */
function fencedRepo(deps: ChunkedUploadDeps, session: UploadSessionRecord, claimedAt: Date, claim: { lost: boolean }): ArtifactIntakeDeps['repo'] {
  const report = (err: unknown, operation: string) => reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation, context: { uploadId: session.id, tenantId: session.tenantId }, level: 'warning' });
  return {
    findById: (tenantId, id) => deps.store.repo.findById(tenantId, id),
    async insert(record) {
      let failure: unknown = null;
      try {
        const artifact = await deps.sessions.registerArtifact(session.id, claimedAt, record);
        if (artifact) return artifact;
      } catch (err) {
        failure = err;
      }
      const registered = await deps.store.repo.findByPrefix(record.tenantId, record.r2Prefix).catch((err: unknown) => {
        report(err, 'findRegistered');
        return null;
      });
      if (registered) {
        if (failure) report(failure, 'registerAnswerLost');
        return registered;
      }
      if (failure) throw failure;
      claim.lost = true;
      throw new Error('the upload was taken over before its artifact was registered');
    },
  };
}

type Refuse = <R extends Extract<CompleteUploadResult, { ok: false }>>(result: R) => Promise<R>;

export async function completeUpload(deps: ChunkedUploadDeps, input: UploadCaller & { uploadId: string }): Promise<CompleteUploadResult> {
  const now = (deps.now ?? (() => new Date()))();
  const session = await findOwnedSession(deps.sessions, input, input.uploadId);
  const refused: Refuse = async (result) => {
    // No session ⇒ no journey to join: that span stands alone (`orphanUploadTrace`).
    await chunkedFailureSpan(deps.store, { tenantId: input.tenantId, traceId: session?.traceId ?? orphanUploadTrace(), format: session?.format ?? null, operation: 'complete', code: result.code, reason: result.reason });
    return result;
  };
  if (!session) return refused({ ok: false, code: 'upload_not_found', reason: 'Upload not found' });
  const claimedAt = await deps.sessions.claimComplete(session.tenantId, session.id, claimStaleBefore(now), now);
  if (!claimedAt) return refused({ ok: false, code: 'upload_completing', reason: 'this upload is already being completed' });

  // The claim is given back on EVERY exit that leaves the session in place — a retryable
  // refusal and a throw alike — and kept only once the session is gone (terminal).
  const state = { settled: false };
  try {
    return await completeClaimed(deps, session, claimedAt, refused, state);
  } finally {
    if (!state.settled) await releaseClaimReported(deps.sessions, session.id, claimedAt, session.tenantId);
  }
}

/** Release the claim; a failure is reported (the claim then goes stale and is reclaimable), never masks the outcome. */
async function releaseClaimReported(sessions: Pick<UploadSessionRepository, 'releaseClaim'>, id: string, claimedAt: Date, tenantId: number): Promise<void> {
  try {
    await sessions.releaseClaim(id, claimedAt, tenantId);
  } catch (err) {
    reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation: 'releaseClaim', context: { uploadId: id }, level: 'warning' });
  }
}

/** What a holder whose stale claim another caller retook answers: it touched nothing, the upload is theirs. */
const CLAIM_LOST = { ok: false, code: 'upload_completing', reason: 'this upload was taken over by another complete' } as const;

/**
 * Steps 1-3 under a held claim. Sets `state.settled` once the session is consumed or dropped (terminal), or once
 * the claim is found lost. The insert and every drop are fenced on `claimedAt`, and the claim is re-checked before
 * a file is touched, so a holder whose claim went stale and was retaken stops there: no session, no registration,
 * and no object deleted (one it had completed is removed by the holder that retires the session).
 */
async function completeClaimed(
  deps: ChunkedUploadDeps,
  session: UploadSessionRecord,
  claimedAt: Date,
  refused: Refuse,
  state: { settled: boolean },
): Promise<CompleteUploadResult> {
  const drop = async (): Promise<boolean> => {
    const dropped = await dropSession(deps, session, claimedAt);
    state.settled = true;
    return dropped;
  };
  const lost = () => {
    state.settled = true;
    return refused(CLAIM_LOST);
  };
  const assembled = assembleParts(session, await deps.sessions.listParts(session.id, session.tenantId));
  if (!assembled.ok) return refused({ ok: false, code: 'incomplete_upload', reason: assembled.reason, path: assembled.path });

  let job: JobArtifactTarget | null = null;
  if (session.jobId) {
    const resolved = await resolveJobArtifact(deps.jobArtifacts, { tenantId: session.tenantId, jobId: session.jobId, format: session.format });
    if (!resolved.ok) return (await drop()) ? refused(resolved) : lost();
    job = resolved.target;
  }

  // The claim must still be this caller's before a byte is completed; the insert tests it again, in its own statement.
  if (!(await deps.sessions.holdsClaim(session.id, claimedAt, session.tenantId))) return lost();
  const retryable: { part: RetryablePart } = { part: null };
  const claim = { lost: false };
  const result = await intakeArtifact(
    { ...deps.store, repo: fencedRepo(deps, session, claimedAt, claim) },
    {
      tenantId: session.tenantId,
      id: session.artifactId,
      format: session.format,
      files: assembled.files,
      // Part 1's kept header, asked for one file at a time, a bounded few read ahead.
      readHeader: headerReadAhead(assembled.files, (f) => deps.sessions.readHeader(session.id, f.path, session.tenantId)),
      maxFileBytes: CHUNKED_FILE_MAX_BYTES,
      createdBy: session.createdBy,
      architecture: session.architecture,
      license: session.license,
      base: job ? job.base : session.base,
      adapterOf: job ? null : session.adapterOf,
      provenance: job ? job.provenance : null,
      // The upload's one trace (a job upload's trace IS the job's: init took it from the job).
      traceId: session.traceId,
    },
    multipartWriter(deps.multipart, retryable),
  );
  if (!result.ok && retryable.part) {
    // RETRYABLE: nothing is aborted and the session stays (the claim is released on the way out),
    // so the client re-sends the part and completes again. The intake already recorded this
    // attempt's span, so none is added here.
    return { ok: false, code: 'incomplete_upload', reason: `${retryable.part.path}: a part is not the one stored; re-send it and complete again`, path: retryable.part.path };
  }
  // Taken over before the insert: the completed objects are the new holder's to register or remove.
  if (claim.lost) return lost();
  if (!result.ok) {
    // Terminal (the intake recorded the span): the session and everything it stored go, under this claim
    // only. An insert that committed unseen (its answer AND the lookup after it were lost) has consumed the
    // session, so this drop finds none and the artifact keeps its files.
    return (await drop()) ? result : lost();
  }
  // Registered, and the session went in the same statement: there is no claim to give back.
  state.settled = true;
  if (job) await recordJobArtifact(deps.jobArtifacts, job, result.artifact);
  return { ok: true, artifact: result.artifact, uploadId: session.id };
}

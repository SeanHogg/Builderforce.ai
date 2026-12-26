/**
 * Ending a chunked upload without an artifact: `DELETE /api/models/artifacts/uploads/:id`
 * ({@link abortUpload}), a refused complete, and the stale sweep ({@link sweepStaleUploads}).
 * All three end in {@link dropSession}: the session is retired, its R2 multipart uploads are aborted and
 * its objects deleted, then the session and its parts go.
 *
 * The api runs nothing on a clock (no cron handler, src/noScheduler.regression.test.ts),
 * so the stale sweep is event-driven: opening an upload also aborts, past its response, the tenant's
 * uploads that received no part for {@link STALE_UPLOAD_MS} and are not held by a live complete (a claim older
 * than `COMPLETE_CLAIM_STALE_MS` is a crashed complete, so its session is swept too). The abort and
 * the sweep take the SAME atomic claim a complete takes before they drop anything, so a live
 * complete refuses an abort (`upload_completing`) and is skipped by the sweep. R2 also expires an incomplete multipart upload on its own (7 days
 * by default), so an upload nobody returns to cannot hold storage for ever.
 */
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { removeArtifactFiles } from '../artifactIntake';
import { artifactR2Prefix } from '../artifactLayout';
import type { ArtifactMultipartStore } from '../artifactRepository';
import { fanOutFiles } from '../fileFanOut';
import { STALE_SWEEP_BUDGET_MS, STALE_SWEEP_LIMIT, STALE_UPLOAD_MS, UPLOAD_RETIRED_AT, claimStaleBefore, findOwnedSession, isRetired } from './chunkedUploadPolicy';
import { chunkedFailureSpan } from './chunkedUploadSpans';
import type { ChunkedUploadDeps, UploadCaller, UploadSessionFile, UploadSessionRecord } from './uploadSessionPorts';

const SOURCE = 'modelArtifacts.chunkedUpload';

/** Abort each file's multipart upload; a failure is reported and the rest still abort. */
export async function abortMultipartFiles(multipart: Pick<ArtifactMultipartStore, 'abort'>, files: readonly UploadSessionFile[]): Promise<void> {
  await fanOutFiles(files, async (file) => {
    try {
      if (!file.multipartUploadId) return;
      await multipart.abort(file.key, file.multipartUploadId);
    } catch (err) {
      // An upload already completed (or expired by R2) cannot be aborted; nothing is left to free.
      reportCaughtError(err, { source: SOURCE, operation: 'abortMultipart', context: { key: file.key }, level: 'warning' });
    }
  });
}

/**
 * End an upload that registers no artifact, UNDER the caller's claim (`claimedAt`):
 *
 *   1. RETIRE the session, fenced on the claim. When that matches nothing, another caller retook the
 *      claim, so this one stops: false, no file and no row touched. Once it succeeds, no complete can
 *      ever register from this session (`registerArtifact` needs a claim nobody can take again), so its
 *      bytes are nobody's. They are only ever removed after this step;
 *   2. abort every multipart upload, so an older holder that is still running cannot finish one later;
 *   3. delete the files' objects: one a complete finished, or one R2 finished while answering an error.
 *      The keys are this upload's alone (its artifact id is minted at init);
 *   4. remove the row. LAST: a request cut off before this, or a failed delete of the objects, leaves
 *      the retired row naming them, and the stale sweep runs these same steps again.
 *
 * A database failure records a `dropSession` span on the upload's trace and THROWS (the row is left
 * for the stale sweep; the caller's request fails visibly).
 */
export async function dropSession(
  deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'store'>,
  session: UploadSessionRecord,
  claimedAt: Date,
): Promise<boolean> {
  try {
    const retired = await deps.sessions.retire(session.id, claimedAt, artifactR2Prefix(session.tenantId, session.artifactId), session.tenantId);
    if (!retired) return false;
    if (!retired.registered) {
      await abortMultipartFiles(deps.multipart, session.files);
      if (!(await removeArtifactFiles(deps.store.blobs, session.files.map((file) => file.key)))) return true;
    }
    await deps.sessions.delete(session.id, UPLOAD_RETIRED_AT, session.tenantId);
    return true;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    await chunkedFailureSpan(deps.store, { tenantId: session.tenantId, traceId: session.traceId, format: session.format, operation: 'dropSession', code: 'storage_failed', reason });
    throw err;
  }
}

export type AbortUploadResult = { ok: true } | { ok: false; code: 'upload_not_found' | 'upload_completing'; reason: string };

export async function abortUpload(
  deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'store' | 'now'>,
  input: UploadCaller & { uploadId: string },
): Promise<AbortUploadResult> {
  const session = await findOwnedSession(deps.sessions, input, input.uploadId);
  if (!session) return { ok: false, code: 'upload_not_found', reason: 'Upload not found' };
  // The abort takes THE claim first (the same atomic UPDATE a complete takes): while a complete
  // holds the upload, aborting would delete the bytes it is registering. The claim is never given
  // back — the session is dropped under it (a failed drop leaves it to go stale for the sweep).
  const now = (deps.now ?? (() => new Date()))();
  const refuse = async (): Promise<AbortUploadResult> => {
    const refusal = { ok: false as const, code: 'upload_completing' as const, reason: 'this upload is being completed' };
    await chunkedFailureSpan(deps.store, { tenantId: session.tenantId, traceId: session.traceId, format: session.format, operation: 'abort', code: refusal.code, reason: refusal.reason });
    return refusal;
  };
  const claimedAt = await deps.sessions.claimComplete(session.tenantId, session.id, claimStaleBefore(now), now);
  if (!claimedAt) return refuse();
  // A claim retaken between the claim and the drop (it went stale) leaves the upload to its new holder.
  if (!(await dropSession(deps, session, claimedAt))) return refuse();
  return { ok: true };
}

/**
 * Abort this tenant's abandoned uploads. `listStale` only names candidates: each is CLAIMED (the
 * same atomic UPDATE) before it is dropped, so a complete that claimed it since is never swept
 * from under it. No upload is started on past {@link STALE_SWEEP_BUDGET_MS}: one not reached is neither
 * claimed nor touched, so the next upload's sweep finds it again. Returns how many were dropped.
 * Never fails its caller: a failure is reported.
 */
export async function sweepStaleUploads(deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'store' | 'now'>, tenantId: number): Promise<number> {
  const clock = deps.now ?? (() => new Date());
  const now = clock();
  try {
    const cutoffs = { idleBefore: new Date(now.getTime() - STALE_UPLOAD_MS), claimStaleBefore: claimStaleBefore(now) };
    const stale = await deps.sessions.listStale(tenantId, cutoffs, STALE_SWEEP_LIMIT);
    let dropped = 0;
    for (const session of stale) {
      if (clock().getTime() - now.getTime() >= STALE_SWEEP_BUDGET_MS) break;
      // The claim re-judges idleness in the same statement: a part since `listStale` keeps it.
      // A retired upload has no claim to take: only its removal is left, and doing it twice is harmless.
      const claimedAt = isRetired(session) ? UPLOAD_RETIRED_AT : await deps.sessions.claimStale(tenantId, session.id, cutoffs, now);
      if (!claimedAt) continue;
      if (await dropSession(deps, session, claimedAt)) dropped += 1;
    }
    return dropped;
  } catch (err) {
    reportCaughtError(err, { source: SOURCE, operation: 'sweepStale', context: { tenantId }, level: 'warning' });
    return 0;
  }
}

/**
 * Ending a chunked upload without an artifact: `DELETE /api/models/artifacts/uploads/:id`
 * ({@link abortUpload}), a refused complete, and the stale sweep ({@link sweepStaleUploads}).
 * Every R2 multipart upload of the session is aborted, then the session and its parts go.
 *
 * The api runs nothing on a clock (no cron handler, src/noScheduler.regression.test.ts),
 * so the stale sweep is event-driven: opening an upload first aborts the tenant's uploads that
 * received no part for {@link STALE_UPLOAD_MS} and are not held by a live complete (a claim older
 * than `COMPLETE_CLAIM_STALE_MS` is a crashed complete, so its session is swept too). The abort and
 * the sweep take the SAME atomic claim a complete takes before they drop anything, so a live
 * complete refuses an abort (`upload_completing`) and is skipped by the sweep. R2 also expires an incomplete multipart upload on its own (7 days
 * by default), so an upload nobody returns to cannot hold storage for ever.
 */
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import type { ArtifactMultipartStore } from '../artifactRepository';
import { fanOutFiles } from '../fileFanOut';
import { STALE_SWEEP_LIMIT, STALE_UPLOAD_MS, claimStaleBefore, findOwnedSession } from './chunkedUploadPolicy';
import { chunkedFailureSpan } from './chunkedUploadSpans';
import type { ChunkedUploadDeps, UploadCaller, UploadSessionFile, UploadSessionRecord } from './uploadSessionPorts';

const SOURCE = 'modelArtifacts.chunkedUpload';

/** Abort each file's multipart upload; a failure is reported and the rest still abort. */
export async function abortMultipartFiles(multipart: Pick<ArtifactMultipartStore, 'abort'>, files: readonly UploadSessionFile[]): Promise<void> {
  await fanOutFiles(files, async (file) => {
    try {
      await multipart.abort(file.key, file.multipartUploadId);
    } catch (err) {
      // An upload already completed (or expired by R2) cannot be aborted; nothing is left to free.
      reportCaughtError(err, { source: SOURCE, operation: 'abortMultipart', context: { key: file.key }, level: 'warning' });
    }
  });
}

/**
 * Remove the session and its parts UNDER the caller's claim (`claimedAt`), then abort every multipart
 * upload of it (unless it completed: `abort: false`). The fenced delete comes first: when it matches
 * nothing, the claim went stale and another caller retook it, so this caller stops — false, no file
 * and no row touched. A failed removal records a `dropSession` span on the upload's trace and THROWS
 * (the row is left for the stale sweep, which aborts its files; the caller's request fails visibly).
 */
export async function dropSession(
  deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart'> & Partial<Pick<ChunkedUploadDeps, 'store'>>,
  session: UploadSessionRecord,
  claimedAt: Date,
  options: { abort?: boolean } = {},
): Promise<boolean> {
  let dropped: boolean;
  try {
    dropped = await deps.sessions.delete(session.id, claimedAt, session.tenantId);
  } catch (err) {
    if (deps.store) {
      const reason = err instanceof Error ? err.message : String(err);
      await chunkedFailureSpan(deps.store, { tenantId: session.tenantId, traceId: session.traceId, format: session.format, operation: 'dropSession', code: 'storage_failed', reason });
    }
    throw err;
  }
  if (dropped && options.abort !== false) await abortMultipartFiles(deps.multipart, session.files);
  return dropped;
}

export type AbortUploadResult = { ok: true } | { ok: false; code: 'upload_not_found' | 'upload_completing'; reason: string };

export async function abortUpload(
  deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'now'> & Partial<Pick<ChunkedUploadDeps, 'store'>>,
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
    if (deps.store) await chunkedFailureSpan(deps.store, { tenantId: session.tenantId, traceId: session.traceId, format: session.format, operation: 'abort', code: refusal.code, reason: refusal.reason });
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
 * from under it. Returns how many were dropped. Never fails its caller: a failure is reported.
 */
export async function sweepStaleUploads(deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'now'> & Partial<Pick<ChunkedUploadDeps, 'store'>>, tenantId: number): Promise<number> {
  const now = (deps.now ?? (() => new Date()))();
  try {
    const cutoffs = { idleBefore: new Date(now.getTime() - STALE_UPLOAD_MS), claimStaleBefore: claimStaleBefore(now) };
    const stale = await deps.sessions.listStale(tenantId, cutoffs, STALE_SWEEP_LIMIT);
    let dropped = 0;
    for (const session of stale) {
      // The claim re-judges idleness in the same statement: a part since `listStale` keeps it.
      const claimedAt = await deps.sessions.claimStale(tenantId, session.id, cutoffs, now);
      if (!claimedAt) continue;
      if (await dropSession(deps, session, claimedAt)) dropped += 1;
    }
    return dropped;
  } catch (err) {
    reportCaughtError(err, { source: SOURCE, operation: 'sweepStale', context: { tenantId }, level: 'warning' });
    return 0;
  }
}

/**
 * uploadPart — one part of one file of a chunked upload
 * (`PUT /api/models/artifacts/uploads/:uploadId/parts/:n?path=`). Parts may arrive in any order
 * and in parallel; each is checked on arrival:
 *
 *   - the upload is the caller's (`findOwnedSession`), the path one it declared, and no live
 *     claim holds it (`upload_completing`, 409) — checked up front, and again ATOMICALLY by the
 *     part row's insert (`putPart`), so a claim taken while the bytes stream still wins;
 *   - `n` is a part the declared size has, and the declared body length (Content-Length) is EXACTLY
 *     that part's size (R2 needs equal parts but the last, and the sizes must add up at complete);
 *     a body that then streams more or fewer bytes fails in the store;
 *   - the body is STREAMED to storage while the store hashes it (never buffered whole), and the
 *     part's own sha256 is recorded with R2's etag — complete composes the file's
 *     `sha256-parts-32MiB` digest from these; part 1 keeps the file's first ARTIFACT_HEADER_BYTES
 *     (the package's one header budget) for the format validator at complete;
 *   - one writer at a time holds the part's slot (`reservePart`). A reservation older than
 *     `COMPLETE_CLAIM_STALE_MS` may be taken over, and the body's last bytes reach R2 only while this
 *     writer still holds the slot (`PartBody`), so a slow writer that was taken over never replaces the
 *     part its successor committed.
 *
 * TWO CASES THE FENCE CANNOT CLOSE, because R2 may store a part after the slot is someone else's:
 *   - R2 takes longer than `COMPLETE_CLAIM_STALE_MS` (15 minutes) to store a part once its last bytes
 *     went, and the slot is taken over meanwhile;
 *   - R2's answer is a network error, so the slot is released and the part re-sent, but R2 stores the
 *     first send later, after the re-sent part committed.
 * Either way the stored part's etag is no longer the recorded one, so complete is refused with
 * `InvalidPart` and nothing wrong is ever registered. What that costs (a re-sent part, or the upload)
 * is `RetryablePart` in completeUpload.ts.
 *
 * The body is read only once the slot is reserved, and given up on every failure. Every failure answered
 * here emits ONE `own_model.artifact` span (`chunkedFailureSpan`). A session lookup that THROWS emits none
 * (the upload's trace is unknown and the database is failing): its error goes to the caller as it is.
 */
import { ARTIFACT_HEADER_BYTES } from '@builderforce/model-artifact';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { normaliseArtifactPath } from '../artifactLayout';
import type { ArtifactStoredPart } from '../artifactRepository';
import { claimStaleBefore, completeClaimHeld, expectedPartBytes, findOwnedSession } from './chunkedUploadPolicy';
import { chunkedFailureSpan, orphanUploadTrace } from './chunkedUploadSpans';
import { PartBody } from './partBody';
import type { ChunkedUploadDeps, UploadCaller } from './uploadSessionPorts';

export interface UploadPartInput extends UploadCaller {
  uploadId: string;
  path: string;
  partNumber: number;
  /** The part's bytes, as they arrive. */
  body: ReadableStream<Uint8Array>;
  /** The body's declared length (Content-Length). */
  bytes: number;
}

export type UploadPartResult =
  | { ok: true; partNumber: number; etag: string; sha256: string }
  | { ok: false; code: 'upload_not_found' | 'upload_completing' | 'invalid_part' | 'storage_failed'; reason: string };

type UploadPartFailure = Extract<UploadPartResult, { ok: false }>;

type UploadPartDeps = Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'store' | 'now'>;

export async function uploadPart(deps: UploadPartDeps, input: UploadPartInput): Promise<UploadPartResult> {
  const body = new PartBody(input.body);
  try {
    return await receivePart(deps, input, body);
  } catch (err) {
    // Not answered as a refusal (the session lookup threw, say): the caller reports it, unchanged.
    body.discard('the part was not received');
    throw err;
  }
}

async function receivePart(deps: UploadPartDeps, input: UploadPartInput, body: PartBody): Promise<UploadPartResult> {
  // Every refusal and answered failure ends here: the body is given up and ONE span is written.
  const fail = async (code: UploadPartFailure['code'], reason: string, traceId: string, format: string | null): Promise<UploadPartResult> => {
    body.discard(reason);
    await chunkedFailureSpan(deps.store, { tenantId: input.tenantId, traceId, format, operation: 'uploadPart', code, reason });
    return { ok: false, code, reason };
  };
  const session = await findOwnedSession(deps.sessions, input, input.uploadId);
  if (!session) return fail('upload_not_found', 'Upload not found', orphanUploadTrace(), null);
  // A complete holds the upload: a part now would change bytes it is registering.
  const now = (deps.now ?? (() => new Date()))();
  if (completeClaimHeld(session, now)) {
    return fail('upload_completing', 'this upload is being completed', session.traceId, session.format);
  }
  const refuse = (reason: string) => fail('invalid_part', reason, session.traceId, session.format);
  const path = normaliseArtifactPath(input.path);
  const file = path ? session.files.find((f) => f.path === path) : undefined;
  if (!file) return refuse(`${input.path} is not a file of this upload`);
  const expected = expectedPartBytes(file.bytes, input.partNumber);
  if (expected === null) return refuse(`${file.path} has no part ${input.partNumber}`);
  if (input.bytes !== expected) return refuse(`part ${input.partNumber} of ${file.path} must be ${expected} bytes, got ${input.bytes}`);

  const writer = { tenantId: session.tenantId, uploadId: session.id, path: file.path, partNumber: input.partNumber, writerId: crypto.randomUUID() };
  const staleBefore = claimStaleBefore(now);
  const busy = () => fail('upload_completing', 'this part or upload is busy', session.traceId, session.format);
  // Until the database says otherwise: a reservation whose answer was lost is given up too.
  let mayHold = true;
  let recorded = false;
  let stored: ArtifactStoredPart;
  try {
    mayHold = await deps.sessions.reservePart(writer, staleBefore);
    if (!mayHold) return await busy();
    const bytes = body.open({
      bytes: expected,
      headBytes: input.partNumber === 1 ? ARTIFACT_HEADER_BYTES : 0,
      stillOwner: () => deps.sessions.renewPart(writer, staleBefore),
    });
    stored = await deps.multipart.uploadPart(file.key, file.multipartUploadId, input.partNumber, bytes, expected);
    recorded = await deps.sessions.putPart({ ...writer, etag: stored.etag, sha256: stored.sha256, bytes: expected, header: body.head() }, staleBefore);
  } catch (err) {
    // Refused by the fence, not by storage: another request has this part (or a complete has the upload).
    if (body.superseded) return await busy();
    // R2 may still store a part it answered with a network error (the second case in the header).
    reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation: 'uploadPart', context: { uploadId: session.id, partNumber: input.partNumber } });
    return await fail('storage_failed', 'the part could not be stored', session.traceId, session.format);
  } finally {
    if (mayHold && !recorded) {
      await deps.sessions.abandonPart(writer).catch((err) => {
        reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation: 'abandonPart', context: { uploadId: session.id } });
      });
    }
  }
  // A claim was taken while the bytes streamed: the part row was not written (the insert tests the
  // claim in the same statement), so the complete never lists it. The R2 part is unlisted, and R2
  // drops it with the multipart upload.
  if (!recorded) return fail('upload_completing', 'this upload is being completed', session.traceId, session.format);
  return { ok: true, partNumber: input.partNumber, etag: stored.etag, sha256: stored.sha256 };
}

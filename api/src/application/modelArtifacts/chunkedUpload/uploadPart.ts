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
 *     (the package's one header budget) for the format validator at complete.
 *
 * Every failure emits ONE `own_model.artifact` span (`chunkedFailureSpan`).
 */
import { ARTIFACT_HEADER_BYTES } from '@builderforce/model-artifact';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { normaliseArtifactPath } from '../artifactLayout';
import type { ArtifactStoredPart } from '../artifactRepository';
import { claimStaleBefore, completeClaimHeld, expectedPartBytes, findOwnedSession } from './chunkedUploadPolicy';
import { chunkedFailureSpan, orphanUploadTrace } from './chunkedUploadSpans';
import { keepHead } from './keepHead';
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

export async function uploadPart(deps: Pick<ChunkedUploadDeps, 'sessions' | 'multipart' | 'store' | 'now'>, input: UploadPartInput): Promise<UploadPartResult> {
  const fail = async (code: UploadPartFailure['code'], reason: string, traceId: string, format: string | null): Promise<UploadPartResult> => {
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

  const kept = input.partNumber === 1 ? keepHead(input.body, ARTIFACT_HEADER_BYTES) : null;
  const writer = { tenantId: session.tenantId, uploadId: session.id, path: file.path, partNumber: input.partNumber, writerId: crypto.randomUUID() };
  let reserved = false;
  let recorded = false;
  let stored: ArtifactStoredPart;
  try {
    reserved = await deps.sessions.reservePart(writer, claimStaleBefore(now));
    if (!reserved) return fail('upload_completing', 'this part or upload is busy', session.traceId, session.format);
    stored = await deps.multipart.uploadPart(file.key, file.multipartUploadId, input.partNumber, kept ? kept.body : input.body, expected);
    recorded = await deps.sessions.putPart({
      ...writer,
      etag: stored.etag,
      sha256: stored.sha256,
      bytes: expected,
      header: kept ? kept.head() : null,
    }, claimStaleBefore(now));
  } catch (err) {
    reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation: 'uploadPart', context: { uploadId: session.id, partNumber: input.partNumber } });
    return fail('storage_failed', 'the part could not be stored', session.traceId, session.format);
  } finally {
    if (reserved && !recorded) {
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

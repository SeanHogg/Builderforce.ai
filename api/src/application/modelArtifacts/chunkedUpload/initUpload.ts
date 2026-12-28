/**
 * initUpload — open a chunked artifact upload (`POST /api/models/artifacts/uploads`,
 * docs/specs/own-model.md §4, Artifact upload) for files too large for one Worker request.
 *
 *   1. abandoned uploads of the tenant are aborted (the event-driven stale sweep, at most
 *      STALE_SWEEP_LIMIT of them) past the response: nothing below reads what it frees, because an
 *      upload has no quota over open sessions, and the upload opened here is never idle;
 *   2. the declared files pass the same path / size policy as a small upload (`checkUploadPaths`,
 *      with the chunked size limit); the FORMAT is validated at complete, from part 1's header,
 *      by the one validator;
 *   3. a job token's upload takes the job's rules (`resolveJobArtifact`): the format must be one
 *      the job's recorded output reaches, and base / trace come from the job, never the body;
 *   4. the artifact id is chosen now, and one R2 multipart upload is opened per file under its
 *      prefix, so completing writes nothing new: the bytes are already where the artifact lives.
 *
 * Every refusal emits ONE `own_model.artifact` span on the upload's trace (`chunkedFailureSpan`).
 */
import type { ArtifactBase, ArtifactFormat } from '@builderforce/model-artifact';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { deferPastResponse } from '../../shared/requestScope';
import { resolveJobArtifact } from '../../training/storeJobArtifact';
import { artifactContentType, artifactFileKey, artifactR2Prefix } from '../artifactLayout';
import { fanOutFiles } from '../fileFanOut';
import { checkUploadPaths } from '../validateArtifactFiles';
import { abortMultipartFiles, sweepStaleUploads } from './abortUpload';
import { CHUNKED_FILE_MAX_BYTES, CHUNKED_MAX_UPLOAD_PARTS, CHUNKED_PART_BYTES, partCount } from './chunkedUploadPolicy';
import { chunkedFailureSpan } from './chunkedUploadSpans';
import { newOwnModelTraceId } from '../ownModelSpanSink';
import type { ChunkedUploadDeps, UploadCaller, UploadSessionFile } from './uploadSessionPorts';

export interface InitUploadInput extends UploadCaller {
  createdBy: string | null;
  optimization?: boolean;
  format: ArtifactFormat;
  files: ReadonlyArray<{ path: string; bytes: number; contentType?: string | null }>;
  architecture?: string | null;
  license?: string | null;
  /** Ignored for a job token: the job decides. */
  adapterOf?: string | null;
  base?: ArtifactBase | null;
  traceId?: string | null;
}

export type InitUploadResult =
  | {
      ok: true;
      uploadId: string;
      artifactId: string;
      partSize: number;
      /** The upload's journey trace (`GET /api/telemetry/spans?traceId=`). */
      traceId: string;
      files: Array<{ path: string; key: string; multipartUploadId: string; parts: number }>;
    }
  | { ok: false; code: 'invalid_files'; reason: string; path?: string }
  | { ok: false; code: 'job_not_found' | 'format_not_produced' | 'storage_failed'; reason: string };

type InitUploadFailure = Extract<InitUploadResult, { ok: false }>;

export async function initUpload(deps: ChunkedUploadDeps, input: InitUploadInput): Promise<InitUploadResult> {
  // Never rejects: it reports its own failures.
  const sweep = sweepStaleUploads(deps, input.tenantId);
  if (!deferPastResponse(sweep)) await sweep;

  // The upload's ONE journey trace, fixed here: the caller's (validated at the route), the job's
  // (below), or minted now. Every later span of the upload — part, complete, abort, the intake —
  // reuses the one persisted on the session.
  let traceId = input.traceId?.trim() || newOwnModelTraceId();
  const refused = async (result: InitUploadFailure): Promise<InitUploadResult> => {
    await chunkedFailureSpan(deps.store, { tenantId: input.tenantId, traceId, format: input.format, operation: 'init', code: result.code, reason: result.reason });
    return result;
  };

  const checked = checkUploadPaths(input.files.map((f) => ({ ...f, size: f.bytes })), CHUNKED_FILE_MAX_BYTES);
  if (!checked.ok) return refused({ ok: false, code: 'invalid_files', reason: checked.reason, ...(checked.path ? { path: checked.path } : {}) });
  if (checked.files.reduce((n, f) => n + partCount(f.size), 0) > CHUNKED_MAX_UPLOAD_PARTS) {
    return refused({ ok: false, code: 'invalid_files', reason: `an upload holds at most ${CHUNKED_MAX_UPLOAD_PARTS} parts of ${CHUNKED_PART_BYTES} bytes` });
  }

  let base = input.base ?? null;
  let adapterOf = input.adapterOf ?? null;
  if (input.jobId) {
    const resolved = await resolveJobArtifact(deps.jobArtifacts, { tenantId: input.tenantId, jobId: input.jobId, format: input.format });
    if (!resolved.ok) return refused(resolved);
    base = resolved.target.base;
    traceId = resolved.target.traceId ?? traceId;
    adapterOf = null;
  }

  const newId = deps.newId ?? (() => crypto.randomUUID());
  const artifactId = newId();
  const prefix = artifactR2Prefix(input.tenantId, artifactId);
  // What a failure must abort: every multipart upload opened so far, in the order R2 answered.
  const opened: UploadSessionFile[] = [];
  try {
    const files = await fanOutFiles(checked.files, async (file) => {
      const key = artifactFileKey(prefix, file.path);
      const contentType = artifactContentType(file.contentType);
      const { uploadId } = await deps.multipart.create(key, contentType);
      const session: UploadSessionFile = { path: file.path, bytes: file.size, key, multipartUploadId: uploadId, contentType };
      if (input.jobId && input.optimization && input.format === 'lora-adapter') session.optimization = true;
      opened.push(session);
      return session;
    });
    const id = newId();
    await deps.sessions.insert({
      id,
      tenantId: input.tenantId,
      artifactId,
      format: input.format,
      jobId: input.jobId,
      files,
      architecture: input.architecture?.trim() || null,
      license: input.license?.trim() || null,
      adapterOf,
      base,
      traceId,
      createdBy: input.createdBy,
    });
    return {
      ok: true,
      uploadId: id,
      artifactId,
      partSize: CHUNKED_PART_BYTES,
      traceId,
      files: files.map((f) => ({ path: f.path, key: f.key, multipartUploadId: f.multipartUploadId, parts: partCount(f.bytes) })),
    };
  } catch (err) {
    await abortMultipartFiles(deps.multipart, opened);
    reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation: 'init', context: { tenantId: input.tenantId, format: input.format } });
    return refused({ ok: false, code: 'storage_failed', reason: 'the upload could not be opened' });
  }
}

/**
 * Chunked model artifact upload routes (docs/specs/own-model.md §4, Artifact upload) — mounted at
 * `/api` beside `modelArtifactRoutes`. For a file too large for one Worker request (a multi-GB
 * GGUF or safetensors); a small artifact keeps `POST /api/models/artifacts`. Every route takes a
 * person's session OR a notebook's job token (`trainJobTokenOrSession`); a job token continues
 * only an upload its own job opened, and the job — not the body — decides base, provenance and trace.
 *
 *   POST   /api/models/artifacts/uploads                     { format, files:[{path, bytes}], architecture?,
 *                                                            license?, adapterOf?, baseArtifactId? | baseHfRepo?,
 *                                                            baseRevision?, baseFingerprint?, traceId? (32 hex, else
 *                                                            400 invalid_trace_id) }
 *                                                            → 201 { uploadId, artifactId, partSize, traceId (the
 *                                                            upload's one journey trace), files:[{path, key,
 *                                                            multipartUploadId, parts}] }
 *   PUT    /api/models/artifacts/uploads/:uploadId/parts/:n?path=<file path>
 *                                                            raw body = the part's bytes, Content-Length required (411
 *                                                            without; streamed to R2) → { partNumber, etag, sha256 }
 *   POST   /api/models/artifacts/uploads/:uploadId/complete  → 201 { artifact, artifactDigest } (as a small upload);
 *   DELETE /api/models/artifacts/uploads/:uploadId           aborts every multipart upload → 204
 *
 * While a complete holds an upload, its part PUT, complete and DELETE answer 409 upload_completing.
 *
 * Thin: parse → use case (application/modelArtifacts/chunkedUpload) → status.
 */
import { Hono, type Context } from 'hono';
import { artifactBaseOf } from '@builderforce/model-artifact';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import type { Env, HonoEnv } from '../../env';
import { InternalError } from '../../domain/shared/errors';
import { chunkedUploadServices } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadServices';
import { CHUNKED_PART_BYTES } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadPolicy';
import { initUpload } from '../../application/modelArtifacts/chunkedUpload/initUpload';
import { uploadPart } from '../../application/modelArtifacts/chunkedUpload/uploadPart';
import { completeUpload } from '../../application/modelArtifacts/chunkedUpload/completeUpload';
import { abortUpload } from '../../application/modelArtifacts/chunkedUpload/abortUpload';
import type { UploadCaller } from '../../application/modelArtifacts/chunkedUpload/uploadSessionPorts';
import { trainJobOf, trainJobTokenOrSession } from '../middleware/trainJobTokenAuth';
import { requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import { ARTIFACT_FORMAT_IDS, ARTIFACT_STORAGE_NOT_CONFIGURED, artifactCreated, storeFailure } from './artifactHttp';
import { parseBody, z, zNonEmptyString, zOptionalString, zOptionalTraceId, zOptionalUuid } from './requestBody';

const InitBody = z.object({
  format: z.enum(ARTIFACT_FORMAT_IDS),
  files: z.array(z.object({
    path: zNonEmptyString,
    bytes: z.number().int().positive(),
    contentType: z.string().trim().max(200).optional(),
  })).min(1),
  architecture: zOptionalString,
  license: zOptionalString,
  adapterOf: zOptionalUuid,
  baseArtifactId: zOptionalUuid,
  baseHfRepo: zOptionalString,
  baseRevision: zOptionalString,
  baseFingerprint: zOptionalString,
  traceId: zOptionalTraceId,
});
const zUploadId = z.string().uuid();
const zPartNumber = z.coerce.number().int().positive();

const UPLOAD_NOT_FOUND = { error: 'Upload not found', code: 'upload_not_found' } as const;

function callerOf(c: Context<HonoEnv>): UploadCaller {
  return { tenantId: c.get('tenantId') as number, jobId: trainJobOf(c) };
}

export function createArtifactUploadRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  // Every step stores or drops bytes: DEVELOPER (a job token binds it, trainJobTokenAuth); a viewer gets 403.

  router.post('/models/artifacts/uploads', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const deps = chunkedUploadServices(c.env as Env, db);
    if (!deps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const body = await parseBody(c, InitBody);
    const result = await initUpload(deps, {
      ...(c.req.header('X-BuilderForce-Optimization') === '1' ? { optimization: true } : {}),
      ...callerOf(c),
      createdBy: (c.get('userId') as string | undefined) ?? null,
      format: body.format,
      files: body.files,
      architecture: body.architecture ?? null,
      license: body.license ?? null,
      adapterOf: body.adapterOf ?? null,
      base: artifactBaseOf(body),
      traceId: body.traceId ?? null,
    });
    if (!result.ok) {
      if (result.code === 'storage_failed') throw new InternalError('The upload could not be opened');
      if (result.code === 'job_not_found') return c.json({ error: result.reason, code: result.code }, 404);
      return c.json({ error: result.reason, code: result.code, ...('path' in result && result.path ? { path: result.path } : {}) }, 400);
    }
    return c.json({ uploadId: result.uploadId, artifactId: result.artifactId, partSize: result.partSize, traceId: result.traceId, files: result.files }, 201);
  });

  router.put('/models/artifacts/uploads/:uploadId/parts/:n', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const uploadId = zUploadId.safeParse(c.req.param('uploadId'));
    if (!uploadId.success) return c.json(UPLOAD_NOT_FOUND, 404);
    const partNumber = zPartNumber.safeParse(c.req.param('n'));
    const path = c.req.query('path')?.trim();
    if (!partNumber.success || !path) return c.json({ error: 'a positive part number and ?path= are required', code: 'invalid_part' }, 400);
    // The part is streamed to R2 (never read into memory), which needs its length up front.
    const declared = Number(c.req.header('content-length') ?? NaN);
    if (!Number.isSafeInteger(declared) || declared <= 0) {
      return c.json({ error: 'a part needs its Content-Length', code: 'invalid_part' }, 411);
    }
    if (declared > CHUNKED_PART_BYTES) return c.json({ error: `a part is at most ${CHUNKED_PART_BYTES} bytes`, code: 'invalid_part' }, 413);
    const body = c.req.raw.body;
    if (!body) return c.json({ error: 'a part needs a body', code: 'invalid_part' }, 400);
    const deps = chunkedUploadServices(c.env as Env, db);
    if (!deps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const result = await uploadPart(deps, { ...callerOf(c), uploadId: uploadId.data, path, partNumber: partNumber.data, body, bytes: declared });
    if (!result.ok) {
      if (result.code === 'storage_failed') throw new InternalError('The part could not be stored');
      if (result.code === 'upload_not_found') return c.json(UPLOAD_NOT_FOUND, 404);
      return c.json({ error: result.reason, code: result.code }, result.code === 'upload_completing' ? 409 : 400);
    }
    return c.json({ partNumber: result.partNumber, etag: result.etag, sha256: result.sha256 });
  });

  router.post('/models/artifacts/uploads/:uploadId/complete', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const uploadId = zUploadId.safeParse(c.req.param('uploadId'));
    if (!uploadId.success) return c.json(UPLOAD_NOT_FOUND, 404);
    const deps = chunkedUploadServices(c.env as Env, db);
    if (!deps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const caller = callerOf(c);
    const result = await completeUpload(deps, { ...caller, uploadId: uploadId.data });
    if (!result.ok) {
      if (result.code === 'upload_not_found') return c.json(UPLOAD_NOT_FOUND, 404);
      if (result.code === 'upload_completing') return c.json({ error: result.reason, code: result.code }, 409);
      if (result.code === 'job_not_found') return c.json({ error: result.reason, code: result.code }, 404);
      if (result.code === 'incomplete_upload' || result.code === 'format_not_produced') {
        return c.json({ error: result.reason, code: result.code, ...('path' in result && result.path ? { path: result.path } : {}) }, 400);
      }
      return storeFailure(c, result);
    }
    return artifactCreated(c, result.artifact);
  });

  router.delete('/models/artifacts/uploads/:uploadId', trainJobTokenOrSession(), requireRole(TenantRole.DEVELOPER), async (c) => {
    const uploadId = zUploadId.safeParse(c.req.param('uploadId'));
    if (!uploadId.success) return c.json(UPLOAD_NOT_FOUND, 404);
    const deps = chunkedUploadServices(c.env as Env, db);
    if (!deps) return c.json(ARTIFACT_STORAGE_NOT_CONFIGURED, 503);
    const result = await abortUpload(deps, { ...callerOf(c), uploadId: uploadId.data });
    if (!result.ok) {
      if (result.code === 'upload_completing') return c.json({ error: result.reason, code: result.code }, 409);
      return c.json(UPLOAD_NOT_FOUND, 404);
    }
    return c.body(null, 204);
  });

  return router;
}

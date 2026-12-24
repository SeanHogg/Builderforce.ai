/**
 * L-6: storing artifact bytes needs DEVELOPER. `POST /models/artifacts` and every chunked-upload
 * step (`/models/artifacts/uploads*`: open, part, complete, abort) put or drop bytes, so a viewer's
 * session is refused with 403 BEFORE any storage is touched. A job token binds DEVELOPER itself
 * (`trainJobTokenAuth`), so a notebook still uploads.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ role: 'developer' }));
// A session caller (no job token): the role is the session's.
vi.mock('../middleware/trainJobTokenAuth', () => ({
  trainJobTokenOrSession: () => async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'u1'); c.set('role', access.role); await next(); },
  trainJobOf: () => null,
}));
// Storage "not configured": a caller the gate lets through gets 503, so the services call is the
// proof the gate opened — and its absence the proof it did not.
const services = vi.hoisted(() => ({ artifacts: vi.fn(() => null), chunked: vi.fn(() => null) }));
vi.mock('../../application/modelArtifacts/modelArtifactServices', () => ({ modelArtifactServices: services.artifacts }));
vi.mock('../../application/modelArtifacts/chunkedUpload/chunkedUploadServices', () => ({ chunkedUploadServices: services.chunked }));

const { createModelArtifactRoutes } = await import('./modelArtifactRoutes');
const { createArtifactUploadRoutes } = await import('./artifactUploadRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

const UPLOAD = '00000000-0000-4000-8000-000000000001';

function call(router: ReturnType<typeof createModelArtifactRoutes>, method: string, path: string) {
  router.onError(errorHandler as never);
  // A declared length, so the part route reaches its storage call (it streams, and needs one).
  const body = method === 'DELETE' ? undefined : '{}';
  return router.request(path, { method, headers: { 'content-type': 'application/json', ...(body ? { 'content-length': String(body.length) } : {}) }, body },
    { JWT_SECRET: 'x' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

const UPLOAD_STEPS: Array<[string, string]> = [
  ['POST', '/models/artifacts/uploads'],
  ['PUT', `/models/artifacts/uploads/${UPLOAD}/parts/1?path=model.gguf`],
  ['POST', `/models/artifacts/uploads/${UPLOAD}/complete`],
  ['DELETE', `/models/artifacts/uploads/${UPLOAD}`],
];

beforeEach(() => {
  access.role = 'developer';
  services.artifacts.mockClear();
  services.chunked.mockClear();
});

describe('artifact writes need DEVELOPER', () => {
  it('regression: a viewer\'s POST /models/artifacts is 403 and touches no storage', async () => {
    access.role = 'viewer';
    const res = await call(createModelArtifactRoutes({} as never), 'POST', '/models/artifacts');
    expect(res.status).toBe(403);
    expect(services.artifacts).not.toHaveBeenCalled();
  });

  it.each(UPLOAD_STEPS)('regression: a viewer\'s %s %s is 403 and touches no storage', async (method, path) => {
    access.role = 'viewer';
    const res = await call(createArtifactUploadRoutes({} as never), method, path);
    expect(res.status).toBe(403);
    expect(services.chunked).not.toHaveBeenCalled();
  });

  it('regression: a developer passes the gate on POST /models/artifacts (storage is reached)', async () => {
    const res = await call(createModelArtifactRoutes({} as never), 'POST', '/models/artifacts');
    expect(res.status).toBe(503);
    expect(services.artifacts).toHaveBeenCalledTimes(1);
  });

  it.each(UPLOAD_STEPS)('regression: a developer passes the gate on %s %s (storage is reached)', async (method, path) => {
    const res = await call(createArtifactUploadRoutes({} as never), method, path);
    expect(res.status).not.toBe(403);
    expect(services.chunked).toHaveBeenCalledTimes(1);
  });
});

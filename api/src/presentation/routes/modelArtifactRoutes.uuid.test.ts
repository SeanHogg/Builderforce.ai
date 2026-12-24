/**
 * regression: S3 — an id that names a uuid column is validated at the boundary, so a non-uuid
 * never reaches Postgres (which would answer 500 instead of "not found").
 */
import { describe, expect, it, vi } from 'vitest';

/** The caller's tenant role — set per test (the re-point route requires a developer). */
const access = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'u1'); c.set('role', access.role); await next(); },
}));
vi.mock('../middleware/trainJobTokenAuth', () => ({
  // The session's role, as the real middleware sets it (POST /models/artifacts requires DEVELOPER).
  trainJobTokenOrSession: () => async (c: any, next: any) => { c.set('tenantId', 7); c.set('role', access.role); await next(); },
  trainJobOf: () => null,
}));
const uc = vi.hoisted(() => ({ storeArtifact: vi.fn(), registerArtifact: vi.fn() }));
vi.mock('../../application/modelArtifacts/modelArtifactServices', () => ({
  modelArtifactServices: () => ({ store: { repo: {} }, register: { models: { findBySlug: vi.fn() } }, evals: {} }),
}));
vi.mock('../../application/modelArtifacts/storeArtifact', () => ({ storeArtifact: uc.storeArtifact }));
vi.mock('../../application/modelArtifacts/registerArtifact', () => ({ registerArtifact: uc.registerArtifact }));

const { createModelArtifactRoutes } = await import('./modelArtifactRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function send(path: string, init: RequestInit) {
  const router = createModelArtifactRoutes({} as never);
  router.onError(errorHandler as never);
  return router.request(path, init, { JWT_SECRET: 'x' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

describe('artifact ids are uuids at the boundary', () => {
  it('regression: POST /tenant-models/:slug/artifact with a non-uuid artifactId is 400; nothing is registered', async () => {
    const res = await send('/tenant-models/bot/artifact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ artifactId: 'art-1' }),
    });
    expect(res.status).toBe(400);
    expect(uc.registerArtifact).not.toHaveBeenCalled();
  });

  it.each(['adapterOf', 'baseArtifactId'])('regression: an upload whose %s is not a uuid is 400 invalid_reference; nothing is stored', async (field) => {
    const form = new FormData();
    form.set('format', 'gguf');
    form.set(field, 'models/8/theirs');
    form.append('files', new File([new Uint8Array([0x47, 0x47, 0x55, 0x46])], 'model.gguf'));
    const res = await send('/models/artifacts', { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'invalid_reference' });
    expect(uc.storeArtifact).not.toHaveBeenCalled();
  });

  it('regression: an upload whose traceId is not 32 lowercase hex is 400 invalid_trace_id; nothing is stored', async () => {
    const form = new FormData();
    form.set('format', 'gguf');
    form.set('traceId', 'not-a-trace; DROP');
    form.append('files', new File([new Uint8Array([0x47, 0x47, 0x55, 0x46])], 'model.gguf'));
    const res = await send('/models/artifacts', { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'invalid_trace_id' });
    expect(uc.storeArtifact).not.toHaveBeenCalled();
  });
});

describe('POST /tenant-models/:slug/artifact — role', () => {
  it('regression: a viewer cannot re-point a tenant model (403); nothing is registered', async () => {
    access.role = 'viewer';
    try {
      const res = await send('/tenant-models/bot/artifact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ artifactId: '11111111-2222-4333-8444-555555555555' }),
      });
      expect(res.status).toBe(403);
      expect(uc.registerArtifact).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
    }
  });
});

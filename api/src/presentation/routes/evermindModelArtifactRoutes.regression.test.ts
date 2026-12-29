/**
 * regression: OWN-G012 — the benchmark and export reads moved out of `evermindModelRoutes.ts` into
 * `evermindModelArtifactRoutes.ts` (size budget). The Studio models router still serves every path it
 * served before, and a slug that names no published Evermind model is still a 404 with the same sentence.
 */
import { describe, expect, it, vi } from 'vitest';

const resolveTenantModel = vi.fn();
vi.mock('../../application/llm/tenantModelService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/tenantModelService')>()),
  resolveTenantModel: (...args: unknown[]) => resolveTenantModel(...args),
}));

import { EVERMIND_VENDOR_PREFIX as EVERMIND_PIN_PREFIX } from '@builderforce/model-artifact';
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { createEvermindModelRoutes } from './evermindModelRoutes';
import { registerEvermindArtifactRoutes } from './evermindModelArtifactRoutes';
import { publishedEvermind } from '../../application/modelArtifacts/publishedEvermind';

describe('regression: Studio models router after the artifact-read split', () => {
  it('still serves publish, rollback, test, generate-media, benchmark and export', () => {
    const routes = createEvermindModelRoutes({} as never).routes
      .filter((r) => r.method !== 'ALL')
      .map((r) => `${r.method} ${r.path}`);
    expect(routes).toEqual(expect.arrayContaining([
      'POST /publish',
      'POST /:slug/rollback',
      'POST /:slug/test',
      'POST /:slug/generate-media',
      'POST /:slug/benchmark',
      'GET /:slug/export',
    ]));
  });

  it('resolves a published Evermind model to its immutable ref, and nothing else', async () => {
    resolveTenantModel.mockResolvedValueOnce({ slug: 's', name: 'S', baseModel: `${EVERMIND_PIN_PREFIX}models/7/abc` });
    await expect(publishedEvermind({} as never, {} as never, 7, 's')).resolves.toMatchObject({ ref: 'models/7/abc' });
    resolveTenantModel.mockResolvedValueOnce({ slug: 'g', name: 'G', baseModel: 'gpt-4o' });
    await expect(publishedEvermind({} as never, {} as never, 7, 'g')).resolves.toBeNull();
    resolveTenantModel.mockResolvedValueOnce(null);
    await expect(publishedEvermind({} as never, {} as never, 7, 'none')).resolves.toBeNull();
  });

  it('regression: a published row naming another tenant\'s weights reads as absent, so benchmark / export / test answer 404', async () => {
    resolveTenantModel.mockResolvedValueOnce({ slug: 'x', name: 'X', baseModel: `${EVERMIND_PIN_PREFIX}models/8/theirs` });
    await expect(publishedEvermind({} as never, {} as never, 7, 'x')).resolves.toBeNull();
  });

  it('regression: GET /:slug/export of a non-owned ref is a 404, and no weights are read', async () => {
    resolveTenantModel.mockResolvedValue({ slug: 'x', name: 'X', baseModel: `${EVERMIND_PIN_PREFIX}evermind-models/8/theirs` });
    const head = vi.fn();
    const get = vi.fn();
    // The artifact reads, mounted as the Studio router mounts them, with the caller's tenant set (auth is the router's).
    const app = new Hono<HonoEnv>();
    app.use('*', async (c, next) => { c.set('tenantId', 7); await next(); });
    registerEvermindArtifactRoutes(app, {} as never);
    const res = await app.request('/x/export?format=gguf', {}, { UPLOADS: { head, get } } as never);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'No published BuilderForce model with that slug' });
    expect(get).not.toHaveBeenCalled();
    expect(head).not.toHaveBeenCalled();
    resolveTenantModel.mockReset();
  });
});

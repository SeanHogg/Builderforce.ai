import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const h = vi.hoisted(() => ({
  access: vi.fn(),
  paidModelsAllowed: true,
}));
vi.mock('./access', () => ({
  accessOrRefusal: async (c: { json: (b: unknown, s: number) => Response }) => {
    try {
      return await h.access(c);
    } catch {
      return c.json({ error: 'Unauthorized' }, 401);
    }
  },
}));
vi.mock('../../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../../application/credits/mediaCreditPolicy', () => ({
  mediaCreditPolicy: async () => ({
    plan: 'pro', balance: 10, unmetered: false,
    paidModelsAllowed: h.paidModelsAllowed, autoOnly: !h.paidModelsAllowed, disablePaidOverflow: !h.paidModelsAllowed,
  }),
}));

import { mountMediaEstimateRoutes } from './mediaEstimateRoutes';
import { estimateMediaCredits } from '../../../application/credits/mediaCost';

function app() {
  const router = new Hono();
  mountMediaEstimateRoutes(router as never);
  return router;
}
const get = (path: string) => app().request(path, {}, {});

beforeEach(() => {
  h.paidModelsAllowed = true;
  h.access.mockReset();
  h.access.mockResolvedValue({ tenantId: 1, effectivePlan: 'pro', premiumOverride: false, isSuperadmin: false, tenantUsageOverride: null });
});

describe('GET /v1/media/estimate', () => {
  it('prices an image from the credit rule over its real cost, and returns credits only', async () => {
    const res = await get('/v1/media/estimate?kind=image&model=gemini-3-pro-image-preview&n=2');
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.credits).toBe(estimateMediaCredits({ kind: 'image', model: 'gemini-3-pro-image-preview', images: 2 }));
    expect(body.credits).toBeGreaterThan(0);
    // The vendor's cost is not leaked.
    expect(Object.keys(body)).not.toContain('costMillicents');
  });

  it('a free-tier image or clip estimates zero credits', async () => {
    const image = await (await get('/v1/media/estimate?kind=image&model=@cf/black-forest-labs/flux-1-schnell&n=3')).json() as { credits: number };
    expect(image.credits).toBe(0);
    const video = await (await get('/v1/media/estimate?kind=video&model=alibaba/wan-2.2-fast&seconds=5')).json() as { credits: number };
    expect(video.credits).toBe(0);
  });

  it('prices video per second and clamps to the model duration', async () => {
    const res = await get('/v1/media/estimate?kind=video&model=veo-3.1-fast-generate-preview&seconds=6');
    const body = await res.json() as { credits: number; seconds: number };
    expect(body.credits).toBe(estimateMediaCredits({ kind: 'video', model: 'veo-3.1-fast-generate-preview', seconds: body.seconds }));
    expect(body.credits).toBeGreaterThan(0);
  });

  it('prices voice from the deployment rate', async () => {
    const res = await app().request('/v1/media/estimate?kind=voice&seconds=10', {}, { VOICE_CLONE_COST_MC_PER_SEC: '30' });
    expect(await res.json()).toMatchObject({ kind: 'voice', credits: estimateMediaCredits({ kind: 'voice', env: { VOICE_CLONE_COST_MC_PER_SEC: '30' }, seconds: 10 }) });
  });

  it('with no model, a caller without credits is estimated on the free tier: nothing', async () => {
    h.paidModelsAllowed = false;
    const res = await get('/v1/media/estimate?kind=image&n=4');
    expect(await res.json()).toMatchObject({ credits: 0 });
  });

  it('rejects an unknown kind and out-of-range amounts with 400', async () => {
    expect((await get('/v1/media/estimate?kind=audio')).status).toBe(400);
    expect((await get('/v1/media/estimate?kind=image&n=99')).status).toBe(400);
    expect((await get('/v1/media/estimate?kind=image&n=1.5')).status).toBe(400);
    expect((await get('/v1/media/estimate?kind=voice')).status).toBe(400);
  });

  it('answers 401 when the caller is not authenticated', async () => {
    h.access.mockRejectedValue(new Error('Missing or malformed Authorization header'));
    expect((await get('/v1/media/estimate?kind=image')).status).toBe(401);
  });
});

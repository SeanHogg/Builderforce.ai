/**
 * Video generation — `/llm/v1/videos/*`.
 *
 *   POST /generations   start a clip from a prompt (and optional first frame)  → 202 { id, status }
 *   POST /renders       render a canvas video timeline to MP4 on the server    → 202 { id, status }  (`serverVideoRender`)
 *   GET  /jobs/:id      a job's status and, once finished, its stored result
 *
 * Both kinds are JOBS: a clip takes from 30 seconds to minutes, so the route
 * only validates, gates and hands the job to its Durable Object
 * (`infrastructure/relay/MediaJobDO.ts`), which advances it on its own alarm.
 * Clients poll `/jobs/:id`. Kept out of `llmRoutes.ts` (which is already the
 * size of three modules) — it borrows only that file's auth resolution.
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { parseBody, z } from './requestBody';
import { requireTenantAccess, respondToAccessError, type TenantAccess } from './llmRoutes';
import { featureGateBody, resolveFeatureEntitlement } from '../middleware/featureGate';
import { planLimitRefusal } from '../middleware/planLimitRefusal';
import { VIDEO_PRODUCT_NAMES, mediaProductForPlan } from '../../application/llm/mediaProducts';
import { estimateMediaCredits } from '../../application/credits/mediaCost';
import { mediaCreditPolicy } from '../../application/credits/mediaCreditPolicy';
import { resolveVideoChain } from '../../application/credits/videoChainPolicy';
import { requestDb } from '../../application/shared/dbHandle';
import { videoChainConfigured, videoSecondsFor } from '../../application/llm/videoVendors/registry';
import { mediaJobView, newClipJob, newRenderJob, type MediaJobState } from '../../application/llm/video/mediaJob';
import { buildMovieRenderRequest } from '../../application/llm/video/movieRenderRequest';
import { buildClipRequest } from '../../application/llm/video/clipRequest';

const VideoGenerationBody = z.looseObject({
  prompt: z.string().trim().min(1).max(2_000),
  duration: z.number().positive().max(15).optional(),
  aspect_ratio: z.string().optional(),
  image_url: z.string().optional(),
  model: z.string().optional(),
  seed: z.number().int().optional(),
  useCase: z.string().max(64).optional(),
});

const VideoRenderBody = z.object({
  timeline: z.unknown(),
  sources: z.unknown(),
  useCase: z.string().max(64).optional(),
});

async function startJob(c: Context<HonoEnv>, job: MediaJobState, extra: Record<string, unknown> = {}): Promise<Response> {
  const ns = c.env.MEDIA_JOB;
  if (!ns) return c.json({ error: 'Video generation is not configured on this deployment' }, 503);
  const stub = ns.get(ns.idFromName(`media-job:${job.id}`));
  const res = await stub.fetch('https://media-job/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ job, publicOrigin: new URL(c.req.url).origin }),
  });
  if (!res.ok) return c.json({ error: 'The video job could not be started' }, 502);
  return c.json({ ...mediaJobView(job), ...extra }, 202);
}

export function createVideoRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.post('/generations', async (c) => {
    let access: TenantAccess;
    try { access = await requireTenantAccess(c); } catch (err) { return respondToAccessError(c, err); }
    const body = await parseBody(c, VideoGenerationBody);

    // Paid clip models are what credits buy (`resolveVideoChain`): the free tier only at
    // zero credits, and a pinned paid-only model without credits is a 402.
    const policy = await mediaCreditPolicy(requestDb(c), c.env, access);
    const { refusal, paid, chain } = resolveVideoChain(policy, access, body.model);
    if (refusal) return planLimitRefusal(c, refusal);
    if (!videoChainConfigured(c.env, chain)) {
      return c.json({ error: 'Video generation is not configured: bind POLLINATIONS_API_KEY (or GOOGLE_API_KEY for paid plans).' }, 503);
    }

    const built = buildClipRequest({
      prompt: body.prompt,
      duration: body.duration,
      aspectRatio: body.aspect_ratio,
      imageUrl: body.image_url,
      seed: body.seed,
    });
    if (!built.ok) return c.json({ error: built.error }, 400);
    const request = built.request;

    // What the clip will cost if the first model serves it, shown before it starts.
    const estimatedCredits = estimateMediaCredits({
      kind: 'video', model: chain[0]!, seconds: videoSecondsFor(chain[0]!, request.durationSeconds),
    });

    return startJob(c, newClipJob({
      id: crypto.randomUUID(),
      tenantId: access.tenantId,
      userId: access.userId,
      product: mediaProductForPlan(VIDEO_PRODUCT_NAMES, paid),
      useCase: body.useCase ?? null,
      request,
      chain,
      now: Date.now(),
    }), { estimatedCredits });
  });

  router.post('/renders', async (c) => {
    let access: TenantAccess;
    try { access = await requireTenantAccess(c); } catch (err) { return respondToAccessError(c, err); }
    // Browser export works on every plan; rendering offline is the paid convenience.
    const entitlement = await resolveFeatureEntitlement(c.env, access.tenantId, access.userId, 'serverVideoRender');
    if (!entitlement.entitled) return c.json(featureGateBody(entitlement), 402);
    if (!c.env.MEDIA_RENDER_CONTAINER) return c.json({ error: 'Server rendering is not configured on this deployment' }, 503);
    const body = await parseBody(c, VideoRenderBody);
    const built = buildMovieRenderRequest({
      timeline: body.timeline,
      sources: body.sources,
      tenantId: access.tenantId,
      publicOrigin: new URL(c.req.url).origin,
    });
    if (!built.ok) return c.json({ error: built.error }, 400);
    return startJob(c, newRenderJob({
      id: crypto.randomUUID(),
      tenantId: access.tenantId,
      userId: access.userId,
      useCase: body.useCase ?? null,
      request: built.request,
      now: Date.now(),
    }));
  });

  router.get('/jobs/:id', async (c) => {
    let access: TenantAccess;
    try { access = await requireTenantAccess(c); } catch (err) { return respondToAccessError(c, err); }
    const ns = c.env.MEDIA_JOB;
    if (!ns) return c.json({ error: 'Video generation is not configured on this deployment' }, 503);
    const id = c.req.param('id');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: 'Not found' }, 404);
    const res = await ns.get(ns.idFromName(`media-job:${id}`)).fetch('https://media-job/status');
    if (!res.ok) return c.json({ error: 'Not found' }, 404);
    const job = (await res.json()) as MediaJobState;
    // Another tenant's job is indistinguishable from no job.
    if (job.tenantId !== access.tenantId) return c.json({ error: 'Not found' }, 404);
    return c.json(mediaJobView(job));
  });

  return router;
}

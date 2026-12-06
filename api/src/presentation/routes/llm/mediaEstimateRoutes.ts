/**
 * GET /v1/media/estimate?kind=image|video|voice&model=&n=|seconds= — what a generation
 * will cost in AI credits, BEFORE it starts.
 *
 * The number is `estimateMediaCredits` (the same rule the debit applies to the row's real
 * vendor cost), so the estimate shown and the credits taken agree. Only credits are
 * returned: the vendor's price is ours. With no `model` the estimate is for the model that
 * would serve this caller first (the free tier at zero credits, which costs nothing).
 */
import type { Hono } from 'hono';
import type { HonoEnv } from '../../../env';
import { estimateMediaCredits } from '../../../application/credits/mediaCost';
import { mediaCreditPolicy } from '../../../application/credits/mediaCreditPolicy';
import { resolveVideoChain } from '../../../application/credits/videoChainPolicy';
import { imageModelPoolForPlan } from '../../../application/llm/ImageProxyService';
import { videoSecondsFor } from '../../../application/llm/videoVendors/registry';
import { requestDb } from '../../../application/shared/dbHandle';
import { requireTenantAccess, respondToAccessError, type TenantAccess } from './access';

const MAX_IMAGES = 10;
const MAX_SECONDS = 600;
const DEFAULT_VIDEO_SECONDS = 5;

/** A positive finite number from a query value, or undefined when absent/invalid. */
function positive(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function mountMediaEstimateRoutes(router: Hono<HonoEnv>): void {
  router.get('/v1/media/estimate', async (c) => {
    let access: TenantAccess;
    try {
      access = await requireTenantAccess(c);
    } catch (err) {
      return respondToAccessError(c, err);
    }

    const kind = c.req.query('kind');
    const model = c.req.query('model') || undefined;
    const policy = await mediaCreditPolicy(requestDb(c), c.env, access);

    if (kind === 'image') {
      const images = positive(c.req.query('n')) ?? 1;
      if (!Number.isInteger(images) || images > MAX_IMAGES) return c.json({ error: '`n` must be a whole number of images from 1 to 10' }, 400);
      const resolved = model
        ?? imageModelPoolForPlan(policy.paidModelsAllowed ? access.effectivePlan : 'free', policy.paidModelsAllowed && access.premiumOverride)[0]
        ?? '';
      return c.json({ kind, model: resolved, credits: estimateMediaCredits({ kind, model: resolved, images }) });
    }

    if (kind === 'video') {
      const requested = positive(c.req.query('seconds')) ?? DEFAULT_VIDEO_SECONDS;
      if (requested > MAX_SECONDS) return c.json({ error: '`seconds` is too long' }, 400);
      const resolved = model ?? resolveVideoChain(policy, access, undefined).chain[0] ?? '';
      const seconds = videoSecondsFor(resolved, requested);
      return c.json({ kind, model: resolved, seconds, credits: estimateMediaCredits({ kind, model: resolved, seconds }) });
    }

    if (kind === 'voice') {
      const seconds = positive(c.req.query('seconds'));
      if (seconds === undefined || seconds > MAX_SECONDS) return c.json({ error: '`seconds` is required for a voice estimate' }, 400);
      return c.json({ kind, seconds, credits: estimateMediaCredits({ kind, env: c.env, seconds }) });
    }

    return c.json({ error: '`kind` must be image, video or voice' }, 400);
  });
}

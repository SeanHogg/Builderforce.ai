/**
 * Together.ai image-generation vendor module — free-tier image gen via the
 * OpenAI-compatible `/v1/images/generations` endpoint at api.together.xyz.
 *
 * One of the FREE vendors the image cascade interleaves (with Cloudflare, Hugging
 * Face and Pollinations) before falling through to paid Gemini / FluxAPI.
 *
 * Authenticates with `TOGETHER_API_KEY`.
 */

import {
  noImageError,
  parseImageSize,
  type ImageGenParams,
  type ImageGenResult,
  type ImageVendorModelEntry,
} from './types';
import { singleCallImageVendor } from './singleCallImageVendor';

const ENDPOINT = 'https://api.together.xyz/v1/images/generations';

/**
 * Free Together image models. `FLUX.1-schnell-Free` is Together's free-tier
 * hosted Flux Schnell. `Lykon/DreamShaper` was removed 2026-10-10: Together answers
 * 404 for it (DreamShaper is still served by Cloudflare and Pollinations).
 */
const CATALOG: ReadonlyArray<ImageVendorModelEntry> = [
  { id: 'black-forest-labs/FLUX.1-schnell-Free', tier: 'FREE', label: 'Flux Schnell (Together · Free)', brand: 'Black Forest Labs' },
];

function buildBody(params: ImageGenParams): Record<string, unknown> {
  const dim = parseImageSize(params.size);
  return {
    model: params.model,
    prompt: params.prompt,
    ...(dim ? { width: dim.width, height: dim.height } : {}),
    ...(params.n != null ? { n: params.n } : {}),
    ...(params.responseFormat === 'b64_json' ? { response_format: 'b64_json' } : {}),
    ...(params.extraBody ?? {}),
  };
}

/** Together returns the OpenAI-shaped `{ created, data: [{ url|b64_json|revised_prompt }] }`. */
function parseTogetherResponse(model: string, raw: unknown): ImageGenResult {
  const r = raw as {
    created?: number;
    data?: Array<{ url?: string; b64_json?: string; revised_prompt?: string }>;
  };
  const data = Array.isArray(r.data) ? r.data : [];
  if (data.length === 0) {
    // 200 OK with no image — treat as retryable so the cascade advances.
    throw noImageError('together', model);
  }
  return {
    created: typeof r.created === 'number' ? r.created : Math.floor(Date.now() / 1000),
    model,
    data: data.map((d) => ({
      ...(d.url ? { url: d.url } : {}),
      ...(d.b64_json ? { b64_json: d.b64_json } : {}),
      ...(d.revised_prompt ? { revised_prompt: d.revised_prompt } : {}),
    })),
  };
}

export const togetherImageModule = singleCallImageVendor({
  id: 'together',
  catalog: CATALOG,
  defaultTier: 'FREE',
  apiKeyFrom: (env) => env.TOGETHER_API_KEY ?? null,
  request: (params) => ({ endpoint: ENDPOINT, body: buildBody(params) }),
  parse: parseTogetherResponse,
});

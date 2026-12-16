import type { ImageGenerationCreateParams, ImageGenerationResponse } from '../domain/types';
import { ApiResource } from './ApiResource';
import { splitTransportOptions } from './transportOptions';

/**
 * `client.images.generate({ prompt, ... })` — OpenAI-compatible image generation
 * routed through the Builderforce gateway. The gateway cascades its free vendors
 * (Cloudflare Workers AI, Together, Hugging Face, Pollinations) → paid Gemini /
 * FluxAPI → premium FluxAPI fallback so callers always see a successful
 * response unless every upstream is saturated. Read
 * `_builderforce.resolvedModel` / `resolvedVendor` to detect which vendor
 * served the request.
 *
 * Image generations are billed against the tenant's daily token budget at a
 * flat per-image rate (currently ~1000 tokens/image — deliberately conservative).
 * Hitting the cap returns the same `402 daily_token_limit_reached` envelope
 * as chat — caller code that already handles that path needs no changes.
 */
export class ImagesApi extends ApiResource {
  generate(params: ImageGenerationCreateParams): Promise<ImageGenerationResponse> {
    const { body, request } = splitTransportOptions(params);
    return this.http.postJson<ImageGenerationResponse>('/llm/v1/images/generations', body, request);
  }
}

/**
 * Image-vendor registry — single source of truth for which vendor owns which
 * image model, tier classification, and dispatch. Mirrors the chat
 * `vendors/registry.ts` shape so future shared tooling (admin UI, health
 * probes) can iterate both surfaces uniformly.
 *
 * Adding a new image vendor: add to `MODULES` below; the shared media
 * registry (`../mediaVendorRegistry.ts`) derives the rest.
 */

import { cloudflareImageModule } from './cloudflare';
import { fluxApiModule } from './fluxapi';
import { googleImageModule } from './googleai';
import { huggingFaceImageModule } from './huggingface';
import { pollinationsImageModule } from './pollinations';
import { togetherImageModule } from './together';
import {
  type ImageGenParams,
  type ImageGenResult,
  type ImageModelTier,
  type ImageVendorEnv,
  type ImageVendorId,
  type ImageVendorModule,
} from './types';
import { createMediaVendorRegistry, MediaCascadeExhaustedError, walkMediaCascade, type MediaDispatchAttempt } from '../mediaVendorRegistry';

/**
 * Vendor priority — the ONE list everything else derives from. Free vendors
 * first (Cloudflare's daily neuron allowance, Together, Hugging Face's monthly
 * credit, Pollinations), then the billed ones (Gemini, FluxAPI). Within a pool
 * the composer interleaves vendors (see {@link imageModelsByTierPrefixed}), so
 * this order decides who LEADS each round, not who monopolises it.
 */
const MODULES: ReadonlyArray<ImageVendorModule> = [
  cloudflareImageModule,
  togetherImageModule,
  huggingFaceImageModule,
  pollinationsImageModule,
  googleImageModule,
  fluxApiModule,
];

/** Everything derived from {@link MODULES} — see `mediaVendorRegistry.ts`. */
const REGISTRY = createMediaVendorRegistry<ImageVendorId, ImageVendorEnv, ImageVendorModule>(MODULES, 'together');

/** Every registered image vendor id, in priority order (health probe, admin views). */
export function getAllImageVendorIds(): ImageVendorId[] {
  return REGISTRY.ids();
}

/** True when at least one image vendor has its credentials bound — the gateway's
 *  "is image generation configured at all" check. */
export function anyImageVendorBound(env: ImageVendorEnv): boolean {
  return REGISTRY.anyBound(env);
}

export function vendorForImageModel(modelId: string): ImageVendorId {
  return REGISTRY.vendorFor(modelId);
}

export function imageVendorKeyBound(env: ImageVendorEnv, vendor: ImageVendorId): boolean {
  return REGISTRY.keyBound(env, vendor);
}

/** Tier of a (prefixed or bare) model id — the prefix is stripped before the
 *  catalog lookup, so a prefixed paid model is never misread as the default tier. */
export function tierForImageModel(modelId: string): ImageModelTier {
  return REGISTRY.tierFor(modelId);
}

export function getImageModule(id: ImageVendorId): ImageVendorModule {
  return REGISTRY.module(id);
}

/** Vendor-prefixed, vendor-interleaved model ids of the given tiers. */
export function imageModelsByTierPrefixed(...tiers: ImageModelTier[]): string[] {
  return REGISTRY.modelsByTierPrefixed(...tiers);
}

// ---------------------------------------------------------------------------
// Dispatch — walk an image-model chain across vendors
// ---------------------------------------------------------------------------

type ImageDispatchBody = Omit<ImageGenParams, 'apiKey' | 'model'>;

export type ImageDispatchAttempt = MediaDispatchAttempt<ImageVendorId>;

/**
 * Thrown when every candidate in the image cascade fails. Carries the
 * structured `attempts[]` so the orchestrator can surface per-vendor failure
 * details in the response envelope.
 */
export class ImageCascadeExhaustedError extends MediaCascadeExhaustedError<ImageDispatchAttempt> {
  constructor(attempts: ReadonlyArray<ImageDispatchAttempt>, skippedNoKey: ReadonlyArray<string>) {
    super('AI image', attempts, skippedNoKey);
    this.name = 'ImageCascadeExhaustedError';
  }
}

interface ImageDispatchParams extends ImageDispatchBody {
  env: ImageVendorEnv;
  modelChain: string[];
}

interface ImageDispatchResult extends ImageGenResult {
  modelUsed: string;
  vendorUsed: ImageVendorId;
  attempts: ImageDispatchAttempt[];
}

/** Walk a model chain. Throws ImageCascadeExhaustedError if every model fails. */
export async function dispatchImageVendor(params: ImageDispatchParams): Promise<ImageDispatchResult> {
  const { env, modelChain, ...rest } = params;
  if (modelChain.length === 0) {
    throw new Error('dispatchImageVendor: modelChain is empty');
  }

  const { result, used, attempts } = await walkMediaCascade({
    surface: 'imageVendors',
    operation: 'dispatchImageVendor',
    advancing: 'trying next in chain',
    candidates: modelChain.map((model) => {
      const { vendorId, vendorModel } = REGISTRY.resolve(model);
      return { vendor: vendorId, model, vendorModel };
    }),
    apiKeyOf: (vendor) => REGISTRY.module(vendor).apiKeyFrom(env),
    call: ({ vendor, vendorModel }, apiKey) => REGISTRY.module(vendor).generate({ ...rest, apiKey, model: vendorModel }),
    exhausted: (failed, skippedNoKey) => new ImageCascadeExhaustedError(failed, skippedNoKey),
  });
  return { ...result, modelUsed: used.model, vendorUsed: used.vendor, attempts };
}

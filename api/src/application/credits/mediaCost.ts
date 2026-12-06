/**
 * MEDIA COST — the ONE price source for image, video and voice.
 *
 * Media used to be logged as placeholder tokens (a flat count per image or per second) that
 * every rollup then summed as if they were model tokens, and voice cloning priced itself
 * from an environment rate of its own. Here a returned image, a generated second of video
 * and a synthesised second of speech are priced at what the VENDOR charges us, in
 * millicents, and that real figure is what the usage row records (`cost_usd_millicents`).
 * The credit debit and the pre-flight estimate are the same number through `chargeFor`'s
 * rule: `creditsForVendorCostMillicents`.
 *
 * A model's price is its own entry when the vendor publishes one, else its tier's. A FREE
 * tier model costs nothing, so an Auto-served image or clip debits no credits.
 */
import type { ModelTier } from '@builderforce/model-catalog';
import { usdToMillicents } from '@builderforce/spend-contract';
import { nativeModelId } from '@builderforce/model-catalog';
import { tierForImageModel } from '../llm/imageVendors/registry';
import { VIDEO_REGISTRY } from '../llm/videoVendors/registry';
import { creditsForVendorCostMillicents } from '../pricing/apiPriceCard';

export type MediaKind = 'image' | 'video' | 'voice';

/** Vendor USD for one returned image, by tier. */
const IMAGE_USD_BY_TIER: Readonly<Record<ModelTier, number>> = { FREE: 0, STANDARD: 0.04, PREMIUM: 0.08, ULTRA: 0.12 };
/** Vendor USD per generated second of video, by tier. */
const VIDEO_USD_BY_TIER: Readonly<Record<ModelTier, number>> = { FREE: 0, STANDARD: 0.05, PREMIUM: 0.15, ULTRA: 0.4 };

/** Models whose vendor publishes a price that differs from their tier's. */
const IMAGE_USD_BY_MODEL: Readonly<Record<string, number>> = {
  'gemini-2.5-flash-image': 0.039,
  'gemini-3-pro-image-preview': 0.134,
  'flux-kontext-pro': 0.04,
  'flux-kontext-max': 0.08,
};
const VIDEO_USD_BY_MODEL: Readonly<Record<string, number>> = {
  'veo-3.1-fast-generate-preview': 0.15,
};

/** Voice synthesis: millicents per generated second, unless the deployment overrides it. */
export const DEFAULT_VOICE_MILLICENTS_PER_SECOND = 5;

const priceFor = (table: Readonly<Record<string, number>>, model: string): number | undefined =>
  table[model] ?? table[nativeModelId(model)];

/** Real vendor cost of `images` returned by `model`, in millicents. */
export function imageCostMillicents(model: string, images: number): number {
  const count = Math.max(0, Math.floor(images));
  const usd = priceFor(IMAGE_USD_BY_MODEL, model) ?? IMAGE_USD_BY_TIER[tierForImageModel(model)] ?? 0;
  return usdToMillicents(usd * count);
}

/** Real vendor cost of `seconds` of video from `model`, in millicents. */
export function videoCostMillicents(model: string, seconds: number): number {
  const secs = Math.max(0, seconds);
  const usd = priceFor(VIDEO_USD_BY_MODEL, model) ?? VIDEO_USD_BY_TIER[VIDEO_REGISTRY.tierFor(model)] ?? 0;
  return usdToMillicents(usd * secs);
}

/** Real cost of `seconds` of synthesised speech, in millicents; the rate is the deployment's. */
export function voiceCostMillicents(env: { VOICE_CLONE_COST_MC_PER_SEC?: string }, seconds: number): number {
  const parsed = Number(env.VOICE_CLONE_COST_MC_PER_SEC);
  const rate = Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_VOICE_MILLICENTS_PER_SECOND;
  return Math.ceil(Math.max(0, seconds) * rate);
}

/** Credits a media generation will cost, for the estimate shown BEFORE it starts. */
export function estimateMediaCredits(
  request:
    | { kind: 'image'; model: string; images: number }
    | { kind: 'video'; model: string; seconds: number }
    | { kind: 'voice'; env: { VOICE_CLONE_COST_MC_PER_SEC?: string }; seconds: number },
): number {
  switch (request.kind) {
    case 'image': return creditsForVendorCostMillicents(imageCostMillicents(request.model, request.images));
    case 'video': return creditsForVendorCostMillicents(videoCostMillicents(request.model, request.seconds));
    case 'voice': return creditsForVendorCostMillicents(voiceCostMillicents(request.env, request.seconds));
  }
}

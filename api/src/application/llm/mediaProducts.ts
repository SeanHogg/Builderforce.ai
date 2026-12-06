/**
 * Media billing products — the `llm_product` labels image and video generation
 * are logged under, and the unit each one is metered in.
 *
 * Media never consumes the TEXT token cap: the chat cap's exclusion
 * (`tokenUsage.ts`) reads these lists, so a new media kind added here is excluded
 * from chat in one edit. A media row logs no tokens: it carries its real vendor cost
 * (`application/credits/mediaCost.ts`), which is what the credit debit is priced from.
 */

export const IMAGE_PRODUCT_NAMES = ['builderforceImage', 'builderforceImagePro'] as const;
export const VIDEO_PRODUCT_NAMES = ['builderforceVideo', 'builderforceVideoPro'] as const;

export type ImageProductName = (typeof IMAGE_PRODUCT_NAMES)[number];

/** Every media product — what the text-token cap excludes. */
export const MEDIA_PRODUCT_NAMES: readonly string[] = [...IMAGE_PRODUCT_NAMES, ...VIDEO_PRODUCT_NAMES];

/** The free-plan product vs. the paid-plan one — same rule for every media kind. */
export function mediaProductForPlan<T extends readonly [string, string]>(names: T, paid: boolean): T[number] {
  return paid ? names[1] : names[0];
}

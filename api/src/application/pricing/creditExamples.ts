/**
 * CREDIT EXAMPLES — what one image, one second of video and one typical chat turn cost in AI
 * credits, for the "example equivalents" beside the plan allowance on the pricing page.
 *
 * No second formula: each example is a vendor cost (media from `mediaCost`, a chat turn from the
 * price book) run through `chargeFor`, the rule the debit applies, so an example can never
 * disagree with what a real call is charged.
 */
import { computeCostMillicents } from '@builderforce/spend-contract';
import type { Env } from '../../env';
import { CHEAPEST_PAID_CODER } from '../llm/modelPoolFallbacks';
import { pricingOfCall } from '../llm/callPricing';
import { imageCostMillicents, videoCostMillicents } from '../credits/mediaCost';
import { GOOGLE_VIDEO_MODEL_ID } from '../llm/videoVendors/googleai';
import { chargeFor, creditsOf } from './chargeFor';

export interface CreditExamples {
  imageCredits: number;
  videoSecondCredits: number;
  typicalChatTurnCredits: number;
}

/** The paid model the examples are priced on: the default paid model a chat turn lands on. */
export const EXAMPLE_CHAT_MODEL = CHEAPEST_PAID_CODER;
/** The paid image model a "one image" example is priced on. */
export const EXAMPLE_IMAGE_MODEL = 'gemini-2.5-flash-image';
/** The paid video model a "one second of video" example is priced on. */
export const EXAMPLE_VIDEO_MODEL = GOOGLE_VIDEO_MODEL_ID;
/** A representative chat turn: the prompt (history plus the message) and the reply, in tokens. */
export const TYPICAL_CHAT_TURN_TOKENS = { promptTokens: 2_000, completionTokens: 500 } as const;

/** Credits a paid-plan call of this vendor cost is charged: the debit's own rule. */
function creditsFor(vendorCostMillicents: number): number {
  return creditsOf(chargeFor(
    { kind: 'model', surface: 'app', vendorCostMillicents, byoFunded: false, freeRoute: false },
    { plan: 'pro' },
  ));
}

/** Pure: the examples for the three vendor costs. */
export function creditExamplesFor(costs: { imageMillicents: number; videoSecondMillicents: number; chatTurnMillicents: number }): CreditExamples {
  return {
    imageCredits: creditsFor(costs.imageMillicents),
    videoSecondCredits: creditsFor(costs.videoSecondMillicents),
    typicalChatTurnCredits: creditsFor(costs.chatTurnMillicents),
  };
}

/** The examples at today's price book. An unpriced chat model reads as 0, never a made-up figure. */
export async function loadCreditExamples(env: Env): Promise<CreditExamples> {
  const pricing = await pricingOfCall(env, EXAMPLE_CHAT_MODEL, TYPICAL_CHAT_TURN_TOKENS, 'creditExamples.pricing');
  const chatTurnMillicents = pricing
    ? computeCostMillicents(pricing, { ...TYPICAL_CHAT_TURN_TOKENS, totalTokens: TYPICAL_CHAT_TURN_TOKENS.promptTokens + TYPICAL_CHAT_TURN_TOKENS.completionTokens })
    : 0;
  return creditExamplesFor({
    imageMillicents: imageCostMillicents(EXAMPLE_IMAGE_MODEL, 1),
    videoSecondMillicents: videoCostMillicents(EXAMPLE_VIDEO_MODEL, 1),
    chatTurnMillicents,
  });
}

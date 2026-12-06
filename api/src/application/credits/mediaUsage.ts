/**
 * What a media usage row records: NO tokens, and the real vendor cost.
 *
 * Media used to log a placeholder token count per image or second, which every rollup then
 * summed as model tokens. The fields here are the whole of a media row's billing: the usage
 * writer records `costUsdMillicentsOverride` verbatim, and its debit turns it into credits
 * (a FREE tier model is zero, so Auto media debits nothing).
 */
import type { LlmUsage } from '../llm/proxyTypes';
import { imageCostMillicents, videoCostMillicents } from './mediaCost';

export interface MediaUsageFields {
  usage: LlmUsage;
  costUsdMillicentsOverride: number;
}

const NO_TOKENS: LlmUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

const withCost = (costUsdMillicentsOverride: number): MediaUsageFields => ({ usage: { ...NO_TOKENS }, costUsdMillicentsOverride });

export const imageUsageFields = (model: string, images: number): MediaUsageFields => withCost(imageCostMillicents(model, images));
export const videoUsageFields = (model: string, seconds: number): MediaUsageFields => withCost(videoCostMillicents(model, seconds));

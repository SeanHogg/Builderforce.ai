/**
 * The "~4 chars per token" heuristic every host estimates with. The TEXT estimate is memory's
 * `estimateTokens` (`@seanhogg/builderforce-memory/tokens`); memory exports no chars-per-token
 * constant or char-count form, so the chars-per-token figure is tool-output-policy's (the lowest
 * source package, which code and workload both sit above) and the char-count estimate lives here:
 * the gateway's context-fit check, the cost forecast, the router's expected-cost
 * ranking and the on-prem context guards.
 *
 * Estimation only, never billing: accurate to ~15% for English and code and errs
 * slightly high on JSON punctuation, which is the safe direction for a fit check.
 */

import { estimateTokens } from '@seanhogg/builderforce-memory/tokens';
import { TOOL_RESULT_CHARS_PER_TOKEN } from '@builderforce/tool-output-policy';

export const CHARS_PER_TOKEN = TOOL_RESULT_CHARS_PER_TOKEN;

export function estimateTokensFromChars(charCount: number): number {
  return Math.ceil(charCount / CHARS_PER_TOKEN);
}

/** The same heuristic over a text; absent text is zero tokens. */
export function estimateTokensFromText(text: string | null | undefined): number {
  return text ? estimateTokens(text) : 0;
}

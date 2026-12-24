/**
 * THE per-response output ceiling of a model: the most tokens one reply may carry. Declared once here so the
 * gateway's `max_tokens` clamp and a transport's hold sizing (`ModelTransport.maxOutput`) read the same number.
 *
 * Keyed by Anthropic release (`<family>:<major>.<minor>`), so a dated snapshot, a routing prefix
 * (`anthropic/`, `direct/anthropic/`) and either version spelling (`4-5`, `4.5`) all land on one row. Only
 * models whose ceiling is known are listed; any other id is `undefined` (the caller's own fallback applies). Pure.
 */

import { parseAnthropicModelId } from './anthropic.js';
import { nativeModelId } from './modelId.js';

/** The Claude 5 line's (and Opus 4.8's) per-response maximum. */
const CLAUDE_5_MAX_OUTPUT = 128_000;

const MAX_OUTPUT_BY_RELEASE: Readonly<Record<string, number>> = {
  'opus:5.6': CLAUDE_5_MAX_OUTPUT,
  'opus:5.5': CLAUDE_5_MAX_OUTPUT,
  'opus:5.0': CLAUDE_5_MAX_OUTPUT,
  'opus:4.8': CLAUDE_5_MAX_OUTPUT,
  'sonnet:5.6': CLAUDE_5_MAX_OUTPUT,
  'sonnet:5.5': CLAUDE_5_MAX_OUTPUT,
  'sonnet:5.0': CLAUDE_5_MAX_OUTPUT,
  'haiku:5.5': CLAUDE_5_MAX_OUTPUT,
  'fable:5.2': CLAUDE_5_MAX_OUTPUT,
  'fable:5.1': CLAUDE_5_MAX_OUTPUT,
  'haiku:4.5': 64_000,
};

/**
 * The ceiling an Anthropic id that is NOT listed above is assumed to have: the strictest-shape default the
 * gateway already applies to a model a connected account exposes before the catalog lists it. Not returned
 * by {@link maxOutputTokensOf} (an unlisted model's ceiling is unknown, not this).
 */
export const UNLISTED_ANTHROPIC_MAX_OUTPUT_TOKENS = CLAUDE_5_MAX_OUTPUT;

/** The per-response output ceiling of `modelId`, or `undefined` when the model is not one whose ceiling is known. Pure. */
export function maxOutputTokensOf(modelId: string): number | undefined {
  const parsed = parseAnthropicModelId(nativeModelId(modelId));
  return parsed ? MAX_OUTPUT_BY_RELEASE[`${parsed.family}:${parsed.version[0]}.${parsed.version[1]}`] : undefined;
}

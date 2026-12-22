/**
 * `prompt_cache_key` — the ONE rule for whether the caller's prompt-cache routing key
 * reaches an OpenAI-shaped vendor.
 *
 * Every Brain client sends `prompt_cache_key` (an OpenAI prompt-cache routing hint). The
 * gateway does not list it as a standard field, so it travels in `extraBody` — and
 * Google's OpenAI-compatible endpoint rejects ANY unknown field with
 * `400 INVALID_ARGUMENT: Unknown name "prompt_cache_key"`, which failed every Gemini turn.
 *
 * So the key is opt-in per vendor: a module DECLARES it honours the field
 * (`VendorModule.acceptsPromptCacheKey`), and every other vendor never sees it. Default is
 * DROP, so a new strict vendor is safe by default; the cost of a wrong "drop" is only a
 * missed cache-routing hint, while a wrong "send" is a hard 400 on every turn.
 */

/** The wire name of the field. */
export const PROMPT_CACHE_KEY_FIELD = 'prompt_cache_key';

/** The caller's key from a request's `extraBody`, or `undefined` when absent/empty. */
export function callerPromptCacheKey(extraBody: Record<string, unknown> | undefined): string | undefined {
  const key = extraBody?.[PROMPT_CACHE_KEY_FIELD];
  return typeof key === 'string' && key ? key : undefined;
}

/**
 * The `prompt_cache_key` entry to spread LAST into a request body: the caller's own key
 * when the vendor declares it accepts the field (so a vendor transform can neither drop
 * nor clobber it), otherwise nothing. Pair it with {@link withoutPromptCacheKey} on the
 * spread passthrough so a non-accepting vendor never receives the field at all.
 */
export function promptCacheKeyEntry(
  extraBody: Record<string, unknown> | undefined,
  accepts: boolean,
): { prompt_cache_key?: string } {
  const key = accepts ? callerPromptCacheKey(extraBody) : undefined;
  return key ? { prompt_cache_key: key } : {};
}

/** `extra` without the `prompt_cache_key` field (same reference when it has none). */
export function withoutPromptCacheKey(
  extra: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!extra || !(PROMPT_CACHE_KEY_FIELD in extra)) return extra;
  const rest: Record<string, unknown> = { ...extra };
  delete rest[PROMPT_CACHE_KEY_FIELD];
  return rest;
}

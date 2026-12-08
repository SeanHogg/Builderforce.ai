/**
 * THE Anthropic → ledger prompt-token rule. Anthropic reports `input_tokens` EXCLUDING
 * both cache counts, while the ledger (and the OpenAI wire this vendor emits) treats
 * `cache_read` / `cache_creation` as a SUBSET of the prompt — `usageLedger` prices the
 * uncached remainder as `prompt − read − creation`. Reporting input alone made that
 * remainder negative on every cached turn. One rule for the JSON path, the stream
 * translator and the BYO `/v1/messages` meter.
 */
export function anthropicPromptTokens(u: { inputTokens?: number; cacheReadTokens?: number; cacheCreationTokens?: number }): number {
  return (u.inputTokens ?? 0) + (u.cacheReadTokens ?? 0) + (u.cacheCreationTokens ?? 0);
}

/** The prompt-cache fields of an Anthropic usage object, as numbers (absent ⇒ undefined). */
export function anthropicCacheCounts(u: Record<string, unknown> | undefined): { cacheReadTokens?: number; cacheCreationTokens?: number } {
  const read = Number(u?.['cache_read_input_tokens']);
  const creation = Number(u?.['cache_creation_input_tokens']);
  return {
    ...(u?.['cache_read_input_tokens'] != null && Number.isFinite(read) ? { cacheReadTokens: read } : {}),
    ...(u?.['cache_creation_input_tokens'] != null && Number.isFinite(creation) ? { cacheCreationTokens: creation } : {}),
  };
}

/**
 * The OpenAI-shaped `usage` object both the JSON response and the final stream chunk
 * emit. `prompt` already includes the cache counts ({@link anthropicPromptTokens}); the
 * cache fields ride along only when the upstream reported them (`!= null`).
 */
export function toOpenAiUsage(
  prompt: number,
  completion: number,
  cacheRead?: unknown,
  cacheCreation?: unknown,
): Record<string, unknown> {
  return {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: prompt + completion,
    ...(cacheRead != null ? { cache_read_input_tokens: cacheRead } : {}),
    ...(cacheCreation != null ? { cache_creation_input_tokens: cacheCreation } : {}),
  };
}

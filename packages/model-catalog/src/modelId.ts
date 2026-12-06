/**
 * THE routing-prefix strip: a model id's vendor-native tail.
 *
 * Hosts address one model with different routing prefixes — `direct/<vendor>/`,
 * `openai-codex/`, `googleai/`, an OpenRouter `<org>/` — and every rule that matches or prices
 * a model by its own name (price tiers, role ladders, the Anthropic id grammar, per-model
 * media rates, display chips, join keys) needs the same cut. Declared once here so no module
 * re-implements `slice(lastIndexOf('/') + 1)`. Not a dispatchable id: an OpenRouter
 * connection's own id keeps its `<org>/`. Pure.
 */
export function nativeModelId(id: string): string {
  return id.slice(id.lastIndexOf('/') + 1);
}

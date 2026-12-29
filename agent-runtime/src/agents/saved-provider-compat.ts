/**
 * Saved-config compatibility for a model provider, applied where a saved `models.providers` entry is
 * loaded (`normalizeProviders`, which every models.json write runs) and where the provider cascade
 * reads the config directly.
 *
 * After the in-process llama engine and the Ollama-native client were deleted (OWN-G011), two shapes
 * a user may still have saved stopped working:
 *
 * - `api: "llama"` (the in-process node-llama-cpp engine). There is no engine to fall back to, and
 *   quietly re-routing the model would run a different model than the one the user chose, so the
 *   entry is REFUSED with a typed result and a logged migration message pointing at bfi / Synapse.
 * - an Ollama `baseUrl` saved with the OpenAI-compatible `/v1` suffix. The one OpenAI-wire client
 *   appends `/v1` itself, so the saved suffix would be doubled (`/v1/v1/chat/completions`). One
 *   trailing `/v1` (and any trailing slashes) is stripped before the client appends it.
 */

import type { ModelProviderConfig } from "../config/types.models.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";

/** The api id of the deleted in-process llama engine. */
export const LEGACY_LLAMA_API = "llama";

/** Why a saved provider entry is refused. */
export type SavedProviderRefusalCode = "legacy-llama-engine";

/** A saved provider entry that cannot be loaded, with the message the user acts on. */
export interface SavedProviderRefusal {
  code: SavedProviderRefusalCode;
  providerId: string;
  message: string;
}

export type SavedProviderResult =
  | { ok: true; provider: ModelProviderConfig; changed: boolean }
  | { ok: false; refusal: SavedProviderRefusal };

/** The migration message for an `api: "llama"` entry. */
export function legacyLlamaMigrationMessage(providerId: string): string {
  return (
    `Model provider "${providerId}" uses api "llama", the in-process llama engine, which has been removed. ` +
    `Run the model with bfi (\`bfi serve\`) or the BuilderForce Desktop app and select it from there, ` +
    `or change this provider to api "openai-completions" pointing at a local OpenAI-compatible server. ` +
    `The provider was not loaded.`
  );
}

/**
 * A base URL ready for a client that appends `/v1` itself: trailing slashes removed, then ONE trailing
 * `/v1` removed (case-insensitive), then trailing slashes removed again. `""` stays `""`.
 */
export function stripOpenAiWireSuffix(baseUrl: string): string {
  return normalizeBaseUrl(normalizeBaseUrl(baseUrl.trim()).replace(/\/v1$/i, ""));
}

/**
 * One saved provider entry, made loadable or refused. Never a silent fallback: a refused entry is
 * returned as a refusal for the caller to log and drop.
 */
export function normalizeSavedProvider(providerId: string, provider: ModelProviderConfig): SavedProviderResult {
  if ((provider.api as string | undefined) === LEGACY_LLAMA_API) {
    return {
      ok: false,
      refusal: { code: "legacy-llama-engine", providerId, message: legacyLlamaMigrationMessage(providerId) },
    };
  }
  if (provider.api === "ollama" && typeof provider.baseUrl === "string" && provider.baseUrl) {
    const baseUrl = stripOpenAiWireSuffix(provider.baseUrl);
    if (baseUrl !== provider.baseUrl) {
      return { ok: true, provider: { ...provider, baseUrl }, changed: true };
    }
  }
  return { ok: true, provider, changed: false };
}

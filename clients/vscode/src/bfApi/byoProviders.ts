import type * as vscode from "vscode";
import { authed } from "./transport";
import { notSignedInError } from "./notSignedIn";
import { getCurrentWorkspace } from "./workspace";

// ---------------------------------------------------------------------------
// BYO provider connections (bring-your-own model provider accounts)
// ---------------------------------------------------------------------------

/** A configured BYO model provider. */
export interface ByoProvider {
  /** Provider key (anthropic, openai, google, etc.) */
  id: string;
  /** Display name */
  label: string;
  /** How the provider is authenticated (api_key, oauth, etc.) */
  authType: "api_key" | "oauth" | "none";
  /** Whether the connection is currently working */
  isConnected: boolean;
  /** Last error message if not connected */
  error?: string;
  /** API key is configured (masked value not returned) */
  hasApiKey: boolean;
  /** OAuth is connected */
  hasOauth: boolean;
}

/**
 * List the tenant's configured BYO model providers.
 * Returns the providers that have credentials configured (API key or OAuth). An empty list means
 * the tenant has none: signed out, refused, unreachable or an answer without the list all THROW,
 * so a caller can never offer to "add" an account that is already connected.
 */
export async function listByoProviders(secrets: vscode.SecretStorage): Promise<ByoProvider[]> {
  // `providers` is the bare id array kept for older clients; the per-provider facts are
  // in `details`. Reading `providers` as objects (as this did) made every connection's
  // id `undefined`, so the editor offered to "add" providers that were already connected
  // and never showed how a connected one authenticates.
  const r = await authed<{
    details?: Array<{ provider: string; authType?: "api_key" | "oauth"; authAlert?: { reason?: string; status?: number } }>;
  }>(secrets, `/llm/provider-keys`);
  if (!r) throw notSignedInError();
  if (!Array.isArray(r.details)) throw new Error("/llm/provider-keys → no provider list in the answer");
  return r.details.map((d) => ({
    id: d.provider,
    label: d.provider,
    authType: d.authType ?? "api_key",
    isConnected: !d.authAlert,
    ...(d.authAlert ? { error: `${d.authAlert.reason ?? "rejected"} (HTTP ${d.authAlert.status ?? 0})` } : {}),
    hasApiKey: d.authType !== "oauth",
    hasOauth: d.authType === "oauth",
  }));
}

/**
 * Set an API key for a BYO provider.
 */
export async function setByoProviderKey(
  secrets: vscode.SecretStorage,
  provider: string,
  apiKey: string,
): Promise<{ ok: boolean; provider: string } | undefined> {
  const ws = await getCurrentWorkspace(secrets);
  if (!ws) return undefined;
  return authed<{ ok: boolean; provider: string }>(secrets, `/llm/provider-keys/${provider}`, {
    method: "PUT",
    body: JSON.stringify({ apiKey }),
  });
}

/**
 * Remove a BYO provider connection.
 */
export async function removeByoProvider(secrets: vscode.SecretStorage, provider: string): Promise<{ ok: boolean } | undefined> {
  const ws = await getCurrentWorkspace(secrets);
  if (!ws) return undefined;
  return authed<{ ok: boolean }>(secrets, `/llm/provider-keys/${provider}`, {
    method: "DELETE",
  });
}

/**
 * Self-hosted Ollama vendor module — a TENANT'S OWN Ollama instance (typically
 * `http://127.0.0.1:11434` on their connected agent host, or a LAN address), not
 * the managed Ollama Cloud (`ollama.ts`).
 *
 * BYO-only: there is no operator-level connection, and the Worker cannot reach a
 * private/local address on its own — every call rides `requiresLocalEgress`, which
 * routes it through the tenant's connected agent host (`hostEgress.ts`). That relay
 * enforces its own destination fence (`agent-runtime/src/infra/host-egress.ts`): a
 * plain-HTTP request is let through ONLY when its origin matches the ONE Ollama
 * origin the HOST ITSELF already configured (via `builderforce onboard`), on exactly
 * `/api/chat`. This module cannot widen that — it can only ask, and the host decides.
 *
 * Same two-value sentinel pattern `azureOpenai.ts` and `cloudflare.ts` use for a
 * multi-field credential: `apiKeyFrom` composes `<apiKey>::<baseUrl>::<model>` so the
 * registry's `apiKeyFrom(env): string | null` contract stays a single string, and
 * `call` splits it back apart. `apiKey` is usually empty (self-hosted Ollama has no
 * auth by default) but kept for an instance behind a reverse-proxy token. There is no
 * per-connection model CATALOG — one connection names ONE model, exactly like
 * `azure-openai`'s one configured deployment — so `direct/ollama-local/default`
 * always dispatches to whatever model the tenant configured, ignoring the requested
 * catalog id (mirrors Azure's `splitSentinel` pattern exactly).
 */

import { buildOllamaChatBody, parseOllamaResponse } from './ollama';
import { createSelfHostedOpenAIVendor } from './selfHostedOpenAI';

export const ollamaLocalModule = createSelfHostedOpenAIVendor({
  id: 'ollama-local',
  brand: 'Ollama',
  envKey: 'OLLAMA_LOCAL_CONFIG',
  // The native path the on-prem host's egress fence allows (see the module header). No
  // streaming: same native-NDJSON reason as `ollama` (cloud).
  wire: { path: '/api/chat', body: buildOllamaChatBody, parseResponse: parseOllamaResponse },
});

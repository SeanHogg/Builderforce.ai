import { reportCaughtError } from '../../observability/caughtErrorReporter';
/**
 * Direct Anthropic (Claude) vendor module — the last-resort reliability FLOOR for
 * cloud CODING runs. Calls Anthropic's native Messages API
 * (`https://api.anthropic.com/v1/messages`) on the operator's `CLAUDE_API_KEY`,
 * NOT an OpenAI-compatible shim — so the coding cascade can fall back to Claude
 * directly when every OpenRouter-routed paid coder is unreachable (OpenRouter
 * outage, key/credit exhausted).
 *
 * Why this exists separately from the `anthropic/claude-sonnet-5` OpenRouter
 * slug already in the coding pool: that one is metered/served through OpenRouter
 * and shares OpenRouter's availability. This module is a vendor-diverse, fully
 * independent path on a dedicated Anthropic key — so an OpenRouter-wide failure
 * still resolves through Anthropic. It is `autoRoute: false`: it never enters the
 * FREE/PRO auto pools or the user-facing model picker; it is reached ONLY via the
 * curated coding fallback chain (`CODING_PREMIUM_FALLBACK_MODELS`) or an explicit
 * pin. Builderforce funds these calls, so they are flagged as paid-overflow and
 * capped per-tenant (see `PAID_OVERFLOW_MODELS` in LlmProxyService).
 *
 * Translation: the whole gateway speaks the OpenAI chat-completions shape, so this
 * module translates OpenAI chat → Anthropic Messages on the way in and Anthropic
 * Messages → an OpenAI chat-completion object on the way out (the `raw` it returns
 * is OpenAI-shaped, so the dispatcher's parser, the empty-200 guard, the cloud
 * turn reader (`readProxyChoice`), and the SDK consumer all work unchanged).
 *
 * Streaming IS implemented (`callStream`): a tenant's connected BYO account is now the
 * PRIMARY path for streaming surfaces too (IDE chat, knowledge authoring, agent replies),
 * so this vendor must stream — otherwise the streaming dispatcher would skip it and the
 * connected account would never serve those. `callStream` translates Anthropic's SSE
 * Messages event stream → OpenAI `chat.completion.chunk` SSE frames (the pure per-event
 * mapper `anthropicEventToOpenAiChunks` is unit-tested), so downstream consumers are
 * unchanged. The non-streaming `call()` remains for tool loops that need the whole turn.
 *
 * Layout: this file composes the module; the responsibilities live in `./anthropic/`
 * (`catalog`, `schema`, `translate`, `prepare`, `response`, `usage`, `stream`, `errors`).
 * The public surface is re-exported below so importers of `./anthropic` are unchanged.
 */

import {
  fetchWithVendorTimeout,
  parseOpenAIResponse,
  VendorRetryableError,
  type VendorCallParams,
  type VendorCallResult,
  type VendorModule,
  type VendorStreamResult,
} from './types';
import { currentAnthropicModelId } from '@builderforce/model-catalog';
import { CATALOG, tierForAnthropicModel } from './anthropic/catalog';
import { ENDPOINT, OAUTH_APIKEY_PREFIX } from './anthropic/constants';
import { throwAnthropicHttpError } from './anthropic/errors';
import { prepareAnthropicRequest } from './anthropic/prepare';
import { toOpenAIResponse } from './anthropic/response';
import { ANTHROPIC_SCHEMA_DIALECT } from './anthropic/schema';
import { streamAnthropicToOpenAi } from './anthropic/stream';

export { anthropicOutputCap } from './anthropic/catalog';
export { prepareAnthropicRequest } from './anthropic/prepare';
export { toOpenAIResponse } from './anthropic/response';
export { ANTHROPIC_SCHEMA_DIALECT, sanitizeAnthropicJsonSchema } from './anthropic/schema';
export { anthropicEventToOpenAiChunks, newAnthropicStreamState } from './anthropic/stream';
export { anthropicPromptTokens } from './anthropic/usage';

export const anthropicModule: VendorModule = {
  id: 'anthropic',
  catalog: CATALOG,
  schemaDialect: ANTHROPIC_SCHEMA_DIALECT,
  // Every catalog model thinks (adaptive, or always-on for Opus/Fable 5.x), so a
  // non-streaming turn routinely exceeds the free plan's 15s fast-fail: strict-pinned
  // Opus 5.5 timed out 15x at exactly 15000ms (2026-10-03..10) with no fallback.
  attemptTimeoutMs: { default: 90_000 },
  // Sonnet leads plain turns and is the cheaper first rung of the coding floor; Opus
  // leads tool-driven agentic turns. Bare ids: the direct vendor has no route prefix.
  flagships: { agentic: currentAnthropicModelId('opus'), chat: currentAnthropicModelId('sonnet') },
  tierFor: tierForAnthropicModel,
  autoRoute: false, // floor-only: never auto-selected; reached via the coding fallback chain, an explicit pin, or a tenant's connected-BYO seed.
  // Prefer a connected tenant SUBSCRIPTION (OAuth) over the operator's metered API
  // key — a tenant's own subscription is free to us, so when present it wins. The
  // `oauth:` sentinel tells `call`/`callStream` which auth header to use (never sees env).
  apiKeyFrom(env) {
    if (env.CLAUDE_OAUTH_TOKEN) return `${OAUTH_APIKEY_PREFIX}${env.CLAUDE_OAUTH_TOKEN}`;
    return env.CLAUDE_API_KEY ?? null;
  },
  async call(params: VendorCallParams): Promise<VendorCallResult> {
    const { headers, body, isOAuth } = prepareAnthropicRequest(params, false);
    let resp: Response;
    try {
      resp = await fetchWithVendorTimeout('anthropic', params.model, ENDPOINT, {
        method: 'POST', headers, body: JSON.stringify(body),
      }, params.timeoutMs, params.signal, undefined, params.observeHeaders);
    } catch (err) {
      // A THROW here (vs a non-OK Response) is the `code 0 / no response` case — the
      // fetch never got an HTTP status (transport error, timeout, or a synchronous
      // invalid-request throw). Log the EXACT cause server-side so a connected-account
      // failure is diagnosable from `wrangler tail` even when the UI failover plumbing
      // reduces it to "no response". Never logs the credential (only the message).
      reportCaughtError(err, { source: "application/llm/vendors/anthropic.ts", operation: "call", context: { logMessage: `[vendors] anthropic/${params.model} ${isOAuth ? 'OAuth(subscription)' : 'api-key'} call THREW before any HTTP response: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}` } });
      throw err;
    }
    if (resp.ok) {
      const raw = await resp.json();
      const oai = toOpenAIResponse(raw, params.model);
      const parsed = parseOpenAIResponse(oai);
      return { raw: oai, content: parsed.content, ...(parsed.usage ? { usage: parsed.usage } : {}) };
    }
    return throwAnthropicHttpError(resp, params.model, isOAuth);
  },
  async callStream(params: VendorCallParams): Promise<VendorStreamResult> {
    const { headers, body, isOAuth } = prepareAnthropicRequest(params, true);
    const resp = await fetchWithVendorTimeout('anthropic', params.model, ENDPOINT, {
      method: 'POST', headers, body: JSON.stringify(body),
    }, params.timeoutMs, params.signal, undefined, params.observeHeaders);
    if (!resp.ok) return throwAnthropicHttpError(resp, params.model, isOAuth);
    if (!resp.body) throw new VendorRetryableError('anthropic', params.model, 0, 'empty stream body');
    return {
      response: new Response(streamAnthropicToOpenAi(resp.body, params.model), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
      }),
    };
  },
};

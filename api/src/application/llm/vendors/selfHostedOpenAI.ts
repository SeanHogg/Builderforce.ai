/**
 * The ONE module shape for a tenant's OWN OpenAI-wire engine — FreeToken (`freetoken.ts`) and
 * Synapse's `bfi serve` (`bfiServe.ts`).
 *
 * Each serves `POST /v1/chat/completions` (Bearer auth, SSE deltas, `tools`/`tool_calls`), so
 * the module carries NO wire format of its own: it reuses the shared `executeChatCompletion` /
 * `executeChatCompletionStream` transport exactly as the factory-built commercial vendors do,
 * and therefore STREAMS. It is not a `createOpenAICompatibleVendor` call because that factory
 * bakes in ONE fixed vendor host, and a self-hosted engine's address is per-tenant: the base
 * URL and model ride the shared `<apiKey>::<baseUrl>::<model>` sentinel
 * (`selfHostedSentinel.ts`), and the endpoint is composed per call.
 *
 * BYO-only: there is no operator-level connection, and the Worker cannot reach a private or
 * local address on its own, so every call rides `requiresLocalEgress` through the tenant's
 * connected agent host (`hostEgress.ts`), whose fence allows only the origin the HOST itself
 * configured, on exactly {@link SELF_HOSTED_OPENAI_CHAT_PATH}.
 *
 * One connection names ONE model, so `direct/<vendor>/default` always dispatches to the
 * configured model, ignoring the requested catalog id.
 */

import { normalizeSelfHostedBaseUrl, splitSelfHostedSentinel } from './selfHostedSentinel';
import {
  buildOpenAIChatBody,
  executeChatCompletion,
  executeChatCompletionStream,
  forwardCallOpts,
  type VendorCallParams,
  type VendorCallResult,
  type VendorEnv,
  type VendorId,
  type VendorModule,
  type VendorStreamResult,
} from './types';

/** The OpenAI-compatible chat path these engines serve. The on-prem host's egress fence must
 *  allow exactly this path for the configured origin — the two agree byte-for-byte. */
export const SELF_HOSTED_OPENAI_CHAT_PATH = '/v1/chat/completions';

export interface SelfHostedOpenAIVendorSpec {
  id: VendorId;
  /** Brand on the one catalog row (`Configured model (self-hosted <brand>)`). */
  brand: string;
  /** The `VendorEnv` key the tenant's stored sentinel arrives in. */
  envKey: keyof VendorEnv;
}

export function createSelfHostedOpenAIVendor(spec: SelfHostedOpenAIVendorSpec): VendorModule {
  const callOptions = (params: VendorCallParams) => {
    const { apiKey, baseUrl, model } = splitSelfHostedSentinel(spec.id, params.apiKey);
    return {
      vendorId: spec.id,
      endpoint: `${normalizeSelfHostedBaseUrl(baseUrl)}${SELF_HOSTED_OPENAI_CHAT_PATH}`,
      apiKey,
      model,
      // The configured model, never the requested catalog id (`default`).
      body: buildOpenAIChatBody({ ...params, model }),
      ...forwardCallOpts(params),
    };
  };
  return {
    id: spec.id,
    // No `acceptsPromptCacheKey` (drop): a self-hosted engine of unknown strictness.
    catalog: [{ id: 'default', label: `Configured model (self-hosted ${spec.brand})`, brand: spec.brand, tier: 'FREE' }],
    tierFor: () => 'FREE',
    // A tenant's own runtime is not a reliable cloud backend — reachable ONLY via an
    // explicit `direct/<vendor>/default` pin.
    autoRoute: false,
    apiKeyFrom(env: VendorEnv): string | null {
      const value = env[spec.envKey];
      return typeof value === 'string' ? value : null;
    },
    async call(params: VendorCallParams): Promise<VendorCallResult> {
      const opts = callOptions(params);
      return executeChatCompletion({ ...opts, body: { ...opts.body, stream: false } });
    },
    // The engine speaks SSE on the OpenAI route, so a streamed dispatch is served incrementally.
    async callStream(params: VendorCallParams): Promise<VendorStreamResult> {
      return executeChatCompletionStream(callOptions(params));
    },
    requiresLocalEgress: true,
    // The tenant's OWN engine (their agent host or LAN).
    runsOnDevice: true,
  };
}

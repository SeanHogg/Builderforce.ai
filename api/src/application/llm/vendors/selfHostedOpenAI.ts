/**
 * The ONE module shape for a tenant's OWN engine — FreeToken (`freetoken.ts`), Synapse's
 * `bfi serve` (`bfiServe.ts`) and self-hosted Ollama (`ollamaLocal.ts`, whose native wire is
 * passed as `wire`).
 *
 * The OpenAI-wire engines each serve `POST /v1/chat/completions` (Bearer auth, SSE deltas, `tools`/`tool_calls`), so
 * the module carries NO wire format of its own: it reuses the shared `chatVendorCalls`
 * transport exactly as the factory-built commercial vendors do,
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
import { chatVendorCalls, type VendorEnv, type VendorId, type VendorModule } from './types';

/** The OpenAI-compatible chat path these engines serve. The on-prem host's egress fence must
 *  allow exactly this path for the configured origin — the two agree byte-for-byte. */
export const SELF_HOSTED_OPENAI_CHAT_PATH = '/v1/chat/completions';

export interface SelfHostedOpenAIVendorSpec {
  id: VendorId;
  /** Brand on the one catalog row (`Configured model (self-hosted <brand>)`). */
  brand: string;
  /** The `VendorEnv` key the tenant's stored sentinel arrives in. */
  envKey: keyof VendorEnv;
  /** A native, non-SSE wire instead of the OpenAI one: the module then has no `callStream`. */
  wire?: Pick<Parameters<typeof chatVendorCalls>[0], 'body' | 'parseResponse'> & { path: string };
}

export function createSelfHostedOpenAIVendor(spec: SelfHostedOpenAIVendorSpec): VendorModule {
  const { path = SELF_HOSTED_OPENAI_CHAT_PATH, ...wire } = spec.wire ?? {};
  const { call, callStream } = chatVendorCalls({
    vendorId: spec.id,
    sendsStreamFalse: !spec.wire,
    ...wire,
    // The configured model, never the requested catalog id (`default`).
    connect(params) {
      const { apiKey, baseUrl, model } = splitSelfHostedSentinel(spec.id, params.apiKey);
      return { endpoint: `${normalizeSelfHostedBaseUrl(baseUrl)}${path}`, apiKey, model };
    },
  });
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
    call,
    // An OpenAI-route engine speaks SSE, so a streamed dispatch is served incrementally.
    ...(spec.wire ? {} : { callStream }),
    requiresLocalEgress: true,
    // The tenant's OWN engine (their agent host or LAN).
    runsOnDevice: true,
  };
}

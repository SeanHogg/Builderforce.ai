/**
 * Synapse's own engine, `bfi serve`, as a tenant's self-hosted BYO runtime (the `bfi-serve`
 * provider in `@builderforce/model-catalog`). It serves the OpenAI-compatible
 * `/v1/chat/completions` over the machine model store, so it is the shared self-hosted
 * OpenAI-wire module (`selfHostedOpenAI.ts`), exactly like FreeToken: the
 * `<apiKey>::<baseUrl>::<model>` sentinel, streaming, `requiresLocalEgress` through the
 * tenant's agent host, and `direct/bfi-serve/default` always dispatching to the configured model.
 */

import { createSelfHostedOpenAIVendor } from './selfHostedOpenAI';

export const bfiServeModule = createSelfHostedOpenAIVendor({ id: 'bfi-serve', brand: 'BuilderForce Desktop', envKey: 'BFI_SERVE_CONFIG' });

/**
 * Self-hosted FreeToken vendor module — a TENANT'S OWN FreeToken engine (typically
 * `http://127.0.0.1:1919` on their connected agent host, or a LAN address).
 *
 * FreeToken serves an OpenAI-compatible surface, so unlike `ollama` — whose native `/api/chat`
 * speaks NDJSON and needs its own body builder and parser — it is the shared self-hosted
 * OpenAI-wire module (`selfHostedOpenAI.ts`): the `<apiKey>::<baseUrl>::<model>` sentinel it
 * shares with `ollama-local`, streaming, `requiresLocalEgress` through the tenant's agent
 * host, and `direct/freetoken/default` always dispatching to the configured model.
 */

import { createSelfHostedOpenAIVendor } from './selfHostedOpenAI';

export const freetokenModule = createSelfHostedOpenAIVendor({ id: 'freetoken', brand: 'FreeToken', envKey: 'FREETOKEN_CONFIG' });

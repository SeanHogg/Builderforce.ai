/**
 * The runtime REGISTRY — every runtime a client on the user's machine can drive
 * directly, as data.
 *
 * Membership means "the CLIENT performs this call itself", not "the weights are on this
 * disk". Eight entries are on-device engines (the native `bfi` engine over `bfi serve`, Ollama, llama.cpp, Unsloth, FreeToken,
 * and three engines inside the page: our `bfi` compiled to WebAssembly over WebGPU,
 * WebLLM, and the browser's own built-in model): no account, no metering, available
 * offline, and the only ones local-first routing will try. `kimi-code` is Kimi's hosted API and belongs here anyway: its edge
 * refuses a hosted gateway before reading a credential, while the identical request
 * from the developer's own machine is the personal client the subscription is licensed
 * for. Same mechanism, different reason — hence `onDevice`.
 *
 * The `key-*` rows are a provider's own OpenAI-compatible API called with the person's
 * API KEY (`apiKey: true`): stored only on this machine, sent only to that provider, and
 * never to BuilderForce — so they work signed out. Like Kimi Code they leave the device
 * (`onDevice: false`) and are explicit picks only (`automaticRank` +∞).
 *
 * Kept as DATA so a host never branches on a runtime id: the picker, the probe, the
 * plan and the catalog binding all read the fields below.
 */

/**
 * The runtime ids and the kinds they fall into are DERIVED from the registry rows below
 * (`RUNTIME_DATA`), never restated: add a row and every id union follows. Hosts that need
 * "the engines that run on this device" or "the engines the server stamps" take
 * {@link OnDeviceRuntimeId} / {@link ServerStampedRuntimeId} instead of writing a literal union.
 */
type RuntimeRow = (typeof RUNTIME_DATA)[number];

export type LocalRuntimeId = RuntimeRow['id'];
/** Runtimes whose inference runs on the user's own CPU/GPU (`onDevice: true`). */
export type OnDeviceRuntimeId = Extract<RuntimeRow, { readonly onDevice: true }>['id'];
/** Runtimes reached INSIDE the page (`reach: 'page'`): no server, no URL, nothing to probe over HTTP. */
export type PageRuntimeId = Extract<RuntimeRow, { readonly reach: 'page' }>['id'];
/** Runtimes the server accepts as a client result's engine (`serverStamped: true`). */
export type ServerStampedRuntimeId = Extract<RuntimeRow, { readonly serverStamped: true }>['id'];
/** Runtimes called with the person's own API key, stored on this machine (`apiKey: true`). */
export type ApiKeyRuntimeId = Extract<RuntimeRow, { readonly apiKey: true }>['id'];

/**
 * Where a runtime's calls go, and what (if anything) authenticates them. An on-device
 * engine normally leaves `token` unset; `bfi serve --api-key` and a signed-in Kimi
 * install carry one. Callers never branch on which — they pass the endpoint through.
 */
export interface LocalEndpoint {
  /** Runtime root (unnormalized is fine — every consumer normalizes). */
  baseUrl: string;
  /** Bearer credential, when this runtime needs one. */
  token?: string;
  /**
   * A bearer that outlives no run — a fifteen-minute Kimi token — asked for afresh before
   * every request (`fetchLocal`), so a long run never sends one that expired mid-way.
   * `rejected` is the token the provider just answered 401 to: drop it and get another,
   * or null when there is none better.
   */
  credential?: (rejected?: string) => Promise<string | null>;
}

/** The endpoints a host resolved, per runtime. An absent runtime is simply not offered. */
export type LocalEndpoints = Readonly<Partial<Record<LocalRuntimeId, LocalEndpoint>>>;

/**
 * How the registry decides whether a runtime's model may take a TOOL turn.
 *
 *  - `all`: the runtime grammar-constrains tool calls for every model it serves
 *    (`bfi-server` parses `tools` into decode constraints regardless of the model);
 *  - `probe`: the runtime reports it per model (Ollama's `POST /api/show` →
 *    `capabilities: ["completion", "tools", …]`);
 *  - `unknown`: nothing says — treated as NOT tool-capable. A model that silently
 *    ignores `tools` answers an agent turn with prose about calling a tool, which is a
 *    worse failure than not trying it.
 */
export type LocalToolSupport = 'all' | 'probe' | 'unknown';

/**
 * How a runtime is REACHED.
 *
 *  - `http`: a server on this machine (or Kimi's API) answering the OpenAI routes. It has
 *    a URL a user may configure, and an HTTP prober asks it what it serves;
 *  - `page`: an engine INSIDE the page itself (our WebGPU `bfi`, WebLLM, Chrome's
 *    built-in model via the Prompt API). There is no server, no URL to configure and nothing to probe over HTTP — the
 *    host asks the page API directly and answers the chat route with an in-page shim
 *    (brain-embedded's `pageEnginesFetch`). Every HTTP prober, settings form and endpoint
 *    builder skips it by reading this field, never by comparing ids.
 *
 * A page runtime may also declare {@link LocalRuntime.fallbackReach} `host`: the SAME
 * engine run by the client host process itself, with no page (the editor's extension
 * host loads `bfi-web`'s wasm, CPU backend, in a worker thread).
 */
export type LocalRuntimeReach = 'http' | 'page';

interface LocalRuntimeShape<Id extends string> {
  id: Id;
  /**
   * Automatic local-first preference, lowest first. Explicit model pins never consult it.
   * The engines we ship and size ourselves come first — our `bfi` on WebGPU,
   * then the native `bfi` engine (`bfi serve`), WebLLM — then the browser's built-in model. A third-party server
   * the person runs (Ollama, FreeToken) is tried LAST: it is still a real local engine,
   * but only as good as the window it reports (`probe.ts` reads the one it SERVES) and
   * the tool-call dialect its model writes (`xmlToolCalls.ts` lifts the inline ones).
   */
  automaticRank: number;
  /** Brand token, deliberately NOT localized — "Ollama" is "Ollama" in every catalog. */
  label: string;
  /** The runtime serves ONE vendor-named model, so its probe row's `label` ("Gemini Nano
   *  (Chrome)") is also the runtime's display name — see `localModelLabel`. */
  labelFromProbe?: true;
  /** Inference runs on the user's own CPU/GPU: residency `local`, zero cost, offline, and
   *  eligible for local-first routing. */
  onDevice: boolean;
  /** Where the runtime listens out of the box, or undefined when the host must DISCOVER
   *  it (`bfi serve` announces its port in `bfi.json`; Kimi's endpoint is in its install's config). */
  defaultBaseUrl?: string;
  /** `probe` = ask its OpenAI `/v1/models` route; `declared` = the host already holds the
   *  catalog (Kimi's install config), so probing would be a needless round trip. */
  catalog: 'probe' | 'declared';
  tools: LocalToolSupport;
  /** How it is reached — see {@link LocalRuntimeReach}. */
  reach: LocalRuntimeReach;
  /** How a host may still serve it when its primary reach is unavailable — `host`: a
   *  page runtime whose engine the host can run itself (`bfi`, whose wasm has a CPU
   *  backend), so a pinned model keeps running locally with the page closed. */
  fallbackReach?: 'host';
  /** The `owned_by` values this runtime stamps on its `/v1/models` rows, when distinctive (`bfi serve`: its own models and the tenant artifacts).
   *  `bfi serve` starts at Ollama's port 11434 and walks upward when it is taken, so the
   *  Ollama URL can be answered by bfi; this is how a probe tells them apart. */
  ownedBy?: readonly string[];
  /** The gateway vendor (`direct/<vendor>/<model>`) whose models this runtime serves when
   *  the CLIENT must make the call — Kimi Code, whose edge refuses the gateway. A gateway
   *  ref on that vendor is dispatched from the user's machine (`clientPinOf`). */
  gatewayVendor?: string;
  /**
   * A HOSTED runtime's model ids (the part after `local/<runtime>/`) → the priced catalog id they bill as.
   * Data, not a string rewrite: the device's price book knows `moonshotai/kimi-k3`, never `kimi-code/k3`.
   * Required of every ACCOUNT-backed runtime that is not `onDevice` (a registry test holds that line); a hosted
   * model with no entry here is UNPRICED, which the spend cap and ledger report as unknown, never as free. An
   * `apiKey` runtime lists whatever its provider serves, so it has none: the provider bills the person's key.
   */
  catalogAliases?: Readonly<Record<string, string>>;
  /** The provider chooses sampling per model, so a client sends no `temperature` —
   *  Kimi K3 accepts only `1` and 400s anything else. */
  providerSampling?: true;
  /** The provider accepts `prompt_cache_key` (an OpenAI prompt-cache routing hint). Absent =
   *  the client does not send it: a strict OpenAI-compatible server 400s an unknown field.
   *  Mirrors the gateway's `VendorModule.acceptsPromptCacheKey`. */
  acceptsPromptCacheKey?: true;
  /** The workspace's connected-account provider whose short-lived credential this runtime
   *  is called with (`@builderforce/provider-connect/accounts`) — Kimi Code ↔ `kimi`. */
  accountProvider?: string;
  /** The server's whitelist of a client result's engine (`clientResult.provenance.engine`):
   *  a result served by this runtime is stamped with its own id. A runtime the server does not
   *  list (Ollama, FreeToken) is stamped with the host's own provenance instead. */
  serverStamped?: true;
  /**
   * The provider's own OpenAI-compatible API, called with the person's API KEY. The key is
   * stored only on this machine (a host's OS keychain) and sent only to `defaultBaseUrl` —
   * never to BuilderForce — so a host offers the runtime only once a key is stored and
   * attaches it itself, per request. Never `onDevice`, never automatic, never a
   * `gatewayVendor` (a gateway ref is not diverted to someone's key).
   */
  apiKey?: true;
  /** An `apiKey` runtime: the page where its provider makes a key. */
  keyPageUrl?: string;
  /** An `apiKey` runtime whose model list is public: the route (under the API base) that needs the key, so a check proves it. */
  keyCheckPath?: string;
}

export type LocalRuntime = LocalRuntimeShape<LocalRuntimeId>;

/**
 * The non-routable roots the in-page engines' shim answers, one per page runtime.
 * `.local` never resolves to a real origin, so a request that somehow missed the shim
 * fails rather than leaving the page.
 */
export const BROWSER_ENGINE_BASE_URL = 'http://browser.local';
export const BFI_ENGINE_BASE_URL = 'http://bfi.local';
export const WEBLLM_ENGINE_BASE_URL = 'http://webllm.local';

/** Kimi Code's model ids → the catalog ids the price book knows them under (Moonshot's `kimi-*`). Both the
 *  short form a Kimi Code install lists (`k3`) and the full one (`kimi-k3`) resolve. */
const KIMI_CODE_CATALOG_ALIASES: Readonly<Record<string, string>> = {
  'k2': 'moonshotai/kimi-k2',
  'kimi-k2': 'moonshotai/kimi-k2',
  'kimi-k2-0905': 'moonshotai/kimi-k2-0905',
  'kimi-k2-thinking': 'moonshotai/kimi-k2-thinking',
  'k2.5': 'moonshotai/kimi-k2.5',
  'kimi-k2.5': 'moonshotai/kimi-k2.5',
  'k2.6': 'moonshotai/kimi-k2.6',
  'kimi-k2.6': 'moonshotai/kimi-k2.6',
  'kimi-k2.7-code': 'moonshotai/kimi-k2.7-code',
  'k3': 'moonshotai/kimi-k3',
  'kimi-k3': 'moonshotai/kimi-k3',
  'k3.1-pro': 'moonshotai/kimi-k3.1-pro',
  'k3.1-pro-highspeed': 'moonshotai/kimi-k3.1-pro-highspeed',
  'kimi-k3.1-pro': 'moonshotai/kimi-k3.1-pro',
  // The book prices Kimi's moving alias under its own `~` id; there is no plain `moonshotai/kimi-latest`.
  'kimi-latest': '~moonshotai/kimi-latest',
};

/**
 * The registry rows, literally typed (`as const`) so {@link LocalRuntimeId} and the kind
 * unions above are read off them. `automaticRank`, not array position, owns automatic preference.
 */
const RUNTIME_DATA = [
  { id: 'bfi-serve', automaticRank: 15, label: 'BFI Server (BuilderForce Desktop)', onDevice: true, catalog: 'probe', tools: 'all', reach: 'http', ownedBy: ['bfi', 'tenant'], serverStamped: true },
  {
    id: 'ollama',
    automaticRank: 50,
    label: 'Ollama',
    onDevice: true,
    defaultBaseUrl: 'http://127.0.0.1:11434',
    catalog: 'probe',
    tools: 'probe',
    reach: 'http',
  },
  { id: 'llamacpp', automaticRank: 52, label: 'llama.cpp', onDevice: true, catalog: 'probe', tools: 'unknown', reach: 'http' },
  { id: 'unsloth', automaticRank: 54, label: 'Unsloth', onDevice: true, catalog: 'probe', tools: 'unknown', reach: 'http' },
  {
    id: 'freetoken',
    automaticRank: 60,
    label: 'FreeToken',
    onDevice: true,
    defaultBaseUrl: 'http://127.0.0.1:1919',
    catalog: 'probe',
    tools: 'unknown',
    reach: 'http',
  },
  {
    id: 'bfi',
    automaticRank: 10,
    label: 'BuilderForce Inference (BFI)',
    onDevice: true,
    defaultBaseUrl: BFI_ENGINE_BASE_URL,
    catalog: 'declared',
    tools: 'all',
    reach: 'page',
    fallbackReach: 'host',
    serverStamped: true,
  },
  {
    id: 'webllm',
    automaticRank: 20,
    label: 'WebLLM',
    onDevice: true,
    defaultBaseUrl: WEBLLM_ENGINE_BASE_URL,
    catalog: 'declared',
    tools: 'unknown',
    reach: 'page',
    serverStamped: true,
  },
  {
    id: 'browser',
    automaticRank: 40,
    // PRD 42 · A1 — generic; the probe row carries the vendor's label ("Gemini Nano",
    // "Phi-4-mini"), so the picker shows "Gemini Nano (Chrome)" / "Phi-4-mini (Edge)".
    label: 'Built-in model',
    labelFromProbe: true,
    onDevice: true,
    defaultBaseUrl: BROWSER_ENGINE_BASE_URL,
    catalog: 'declared',
    tools: 'unknown',
    reach: 'page',
    serverStamped: true,
  },
  { id: 'kimi-code', automaticRank: Number.POSITIVE_INFINITY, label: 'Kimi Code', onDevice: false, catalog: 'declared', tools: 'all', reach: 'http', gatewayVendor: 'kimi-code', catalogAliases: KIMI_CODE_CATALOG_ALIASES, providerSampling: true, acceptsPromptCacheKey: true, accountProvider: 'kimi' },
  // A provider's own API with the person's key, stored on this machine (`apiKey`). Brand names, not localized.
  { id: 'key-openai', automaticRank: Number.POSITIVE_INFINITY, label: 'OpenAI (your key)', onDevice: false, defaultBaseUrl: 'https://api.openai.com/v1', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://platform.openai.com/api-keys' },
  { id: 'key-anthropic', automaticRank: Number.POSITIVE_INFINITY, label: 'Anthropic (your key)', onDevice: false, defaultBaseUrl: 'https://api.anthropic.com/v1/', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'key-xai', automaticRank: Number.POSITIVE_INFINITY, label: 'xAI (your key)', onDevice: false, defaultBaseUrl: 'https://api.x.ai/v1', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://console.x.ai/' },
  { id: 'key-openrouter', automaticRank: Number.POSITIVE_INFINITY, label: 'OpenRouter (your key)', onDevice: false, defaultBaseUrl: 'https://openrouter.ai/api/v1', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://openrouter.ai/settings/keys', keyCheckPath: 'key' },
  { id: 'key-moonshot', automaticRank: Number.POSITIVE_INFINITY, label: 'Moonshot AI (your key)', onDevice: false, defaultBaseUrl: 'https://api.moonshot.ai/v1', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://platform.kimi.ai/console/api-keys' },
  { id: 'key-gemini', automaticRank: Number.POSITIVE_INFINITY, label: 'Google Gemini (your key)', onDevice: false, defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://aistudio.google.com/apikey' },
  { id: 'key-deepseek', automaticRank: Number.POSITIVE_INFINITY, label: 'DeepSeek (your key)', onDevice: false, defaultBaseUrl: 'https://api.deepseek.com/v1', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'key-groq', automaticRank: Number.POSITIVE_INFINITY, label: 'Groq (your key)', onDevice: false, defaultBaseUrl: 'https://api.groq.com/openai/v1', catalog: 'probe', tools: 'all', reach: 'http', apiKey: true, keyPageUrl: 'https://console.groq.com/keys' },
] as const satisfies readonly LocalRuntimeShape<string>[];

/** Runtime metadata, in registry order. */
export const LOCAL_RUNTIMES: readonly LocalRuntime[] = RUNTIME_DATA;

/** The runtimes reached over HTTP — what a prober, a settings form or an endpoint
 *  builder iterates. */
export const HTTP_LOCAL_RUNTIMES: readonly LocalRuntime[] = LOCAL_RUNTIMES.filter((r) => r.reach === 'http');

export const LOCAL_RUNTIME_IDS: readonly LocalRuntimeId[] = LOCAL_RUNTIMES.map((r) => r.id);

export function isLocalRuntimeId(value: unknown): value is LocalRuntimeId {
  return typeof value === 'string' && (LOCAL_RUNTIME_IDS as readonly string[]).includes(value);
}

/** The runtimes that run inference on this device — read off the registry's `onDevice` flag. */
export const ON_DEVICE_RUNTIME_IDS: readonly OnDeviceRuntimeId[] = LOCAL_RUNTIMES.filter((r) => r.onDevice).map(
  (r) => r.id as OnDeviceRuntimeId,
);

/** The runtimes called with the person's own API key (`apiKey`) — what a host's key store offers to hold. */
export const API_KEY_RUNTIMES: readonly LocalRuntime[] = LOCAL_RUNTIMES.filter((r) => r.apiKey === true);

export function isApiKeyRuntimeId(value: unknown): value is ApiKeyRuntimeId {
  return typeof value === 'string' && API_KEY_RUNTIMES.some((r) => r.id === value);
}

/** The runtimes the server accepts as a client result's engine — read off `serverStamped`. */
export const SERVER_STAMPED_RUNTIME_IDS: readonly ServerStampedRuntimeId[] = LOCAL_RUNTIMES.filter((r) => r.serverStamped).map(
  (r) => r.id as ServerStampedRuntimeId,
);

export function isOnDeviceRuntimeId(value: unknown): value is OnDeviceRuntimeId {
  return typeof value === 'string' && (ON_DEVICE_RUNTIME_IDS as readonly string[]).includes(value);
}

export function isServerStampedRuntimeId(value: unknown): value is ServerStampedRuntimeId {
  return typeof value === 'string' && (SERVER_STAMPED_RUNTIME_IDS as readonly string[]).includes(value);
}

/**
 * Retired spellings of a runtime id, still read from data written before the rename (saved model refs,
 * settings, telemetry from older clients). `synapse` was the `bfi serve` engine's id; the label retains the Synapse name.
 * INF-G019 drops this table one release after the rename.
 */
export const LEGACY_RUNTIME_IDS = { synapse: 'bfi-serve' } as const satisfies Readonly<Record<string, LocalRuntimeId>>;

/** A retired runtime spelling still accepted at a wire boundary (INF-G019 drops it with the table). */
export type LegacyRuntimeId = keyof typeof LEGACY_RUNTIME_IDS;

/**
 * THE one reader of a runtime id arriving from outside (a ref segment, a setting, a telemetry field): a
 * current id passes through, a retired spelling maps to its current id, anything else is undefined.
 */
export function normalizeLocalRuntimeId(id: string): LocalRuntimeId | undefined {
  const legacy = Object.prototype.hasOwnProperty.call(LEGACY_RUNTIME_IDS, id) ? LEGACY_RUNTIME_IDS[id as LegacyRuntimeId] : undefined;
  if (legacy) return legacy;
  return isLocalRuntimeId(id) ? id : undefined;
}

/** The registry entry for an id. Total over {@link LocalRuntimeId}. */
export function localRuntime(id: LocalRuntimeId): LocalRuntime {
  return LOCAL_RUNTIMES.find((r) => r.id === id)!;
}

/** The page runtimes a host process can serve itself when no page is open. */
export const HOST_FALLBACK_RUNTIMES: readonly LocalRuntime[] = LOCAL_RUNTIMES.filter((r) => r.fallbackReach === 'host');

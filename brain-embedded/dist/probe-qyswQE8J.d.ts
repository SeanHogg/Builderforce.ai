/**
 * The runtime REGISTRY — every runtime a client on the user's machine can drive
 * directly, as data.
 *
 * Membership means "the CLIENT performs this call itself", not "the weights are on this
 * disk". Six entries are on-device engines (the native `bfi` engine over `bfi serve`, Ollama, FreeToken,
 * and three engines inside the page: our `bfi` compiled to WebAssembly over WebGPU,
 * WebLLM, and the browser's own built-in model): no account, no metering, available
 * offline, and the only ones local-first routing will try. `kimi-code` is Kimi's hosted API and belongs here anyway: its edge
 * refuses a hosted gateway before reading a credential, while the identical request
 * from the developer's own machine is the personal client the subscription is licensed
 * for. Same mechanism, different reason — hence `onDevice`.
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
type LocalRuntimeId = RuntimeRow['id'];
/** Runtimes whose inference runs on the user's own CPU/GPU (`onDevice: true`). */
type OnDeviceRuntimeId = Extract<RuntimeRow, {
    readonly onDevice: true;
}>['id'];
/** Runtimes the server accepts as a client result's engine (`serverStamped: true`). */
type ServerStampedRuntimeId = Extract<RuntimeRow, {
    readonly serverStamped: true;
}>['id'];
/**
 * Where a runtime's calls go, and what (if anything) authenticates them. An on-device
 * engine normally leaves `token` unset; `bfi serve --api-key` and a signed-in Kimi
 * install carry one. Callers never branch on which — they pass the endpoint through.
 */
interface LocalEndpoint {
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
/**
 * The registry rows, literally typed (`as const`) so {@link LocalRuntimeId} and the kind
 * unions above are read off them. `automaticRank`, not array position, owns automatic preference.
 */
declare const RUNTIME_DATA: readonly [{
    readonly id: "bfi-serve";
    readonly automaticRank: 30;
    readonly label: "Synapse";
    readonly onDevice: true;
    readonly catalog: "probe";
    readonly tools: "all";
    readonly reach: "http";
    readonly ownedBy: "bfi";
    readonly serverStamped: true;
}, {
    readonly id: "ollama";
    readonly automaticRank: 50;
    readonly label: "Ollama";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://127.0.0.1:11434";
    readonly catalog: "probe";
    readonly tools: "probe";
    readonly reach: "http";
}, {
    readonly id: "freetoken";
    readonly automaticRank: 60;
    readonly label: "FreeToken";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://127.0.0.1:1919";
    readonly catalog: "probe";
    readonly tools: "unknown";
    readonly reach: "http";
}, {
    readonly id: "bfi";
    readonly automaticRank: 20;
    readonly label: "Builderforce engine";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://bfi.local";
    readonly catalog: "declared";
    readonly tools: "all";
    readonly reach: "page";
    readonly fallbackReach: "host";
    readonly serverStamped: true;
}, {
    readonly id: "webllm";
    readonly automaticRank: 10;
    readonly label: "WebLLM";
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://webllm.local";
    readonly catalog: "declared";
    readonly tools: "unknown";
    readonly reach: "page";
    readonly serverStamped: true;
}, {
    readonly id: "browser";
    readonly automaticRank: 40;
    readonly label: "Built-in model";
    readonly labelFromProbe: true;
    readonly onDevice: true;
    readonly defaultBaseUrl: "http://browser.local";
    readonly catalog: "declared";
    readonly tools: "unknown";
    readonly reach: "page";
    readonly serverStamped: true;
}, {
    readonly id: "kimi-code";
    readonly automaticRank: number;
    readonly label: "Kimi Code";
    readonly onDevice: false;
    readonly catalog: "declared";
    readonly tools: "all";
    readonly reach: "http";
    readonly gatewayVendor: "kimi-code";
    readonly catalogAliases: Readonly<Record<string, string>>;
    readonly providerSampling: true;
    readonly accountProvider: "kimi";
}];

/**
 * What the runtimes on this machine serve RIGHT NOW, and what each model can do.
 *
 * A runtime that is not running is the NORMAL case — a developer with only Ollama still
 * opens the picker — so every failure (refused, wedged, non-OK, malformed) reads as "no
 * models" and the probe never throws. A short timeout keeps a wrong-port endpoint from
 * stalling the caller: this is localhost, where a healthy answer is immediate.
 *
 * `fetch` is injected, never the global: the same probe runs in the editor's Node host,
 * a web page and an MV3 service worker, and a test pins it without patching globals.
 */

/** One model a runtime serves. */
interface LocalModel {
    /** The full `local/<runtime>/<model>` ref. */
    ref: string;
    /** The runtime serving it (named `provider` because every stored ref and picker row
     *  already says so). */
    provider: LocalRuntimeId;
    /** The bare id the runtime itself knows, e.g. `qwen3:8b`. */
    model: string;
    /** The runtime's own human label, when it publishes one (Kimi declares "K2.7 Coding");
     *  a picker falls back to the id. */
    label?: string;
    /** May take a TOOL turn. Absent/false = no — see `LocalToolSupport`: unknown is never
     *  read as capable. */
    tools?: boolean;
    /** Context window in tokens, when the runtime reports one. Absent = unknown. */
    contextTokens?: number;
    /**
     * Readiness of a model the runtime can see but not serve yet — `downloadable` (present
     * but not fetched) or `downloading` (a fetch is in flight). Absent/`ready` = servable
     * now. Routing only ever serves `ready` rows; the others exist so a picker can offer an
     * opt-in Download (PRD 42 · Part A2). Only the `browser` built-in runtime reports these.
     */
    state?: 'ready' | 'downloadable' | 'downloading';
}
/** One runtime's answer. */
interface LocalRuntimeProbe {
    provider: LocalRuntimeId;
    endpoint: LocalEndpoint;
    /** Its catalog route answered OK. False = not running / wrong port / refused. */
    reachable: boolean;
    models: LocalModel[];
}

export type { LocalRuntimeId as L, OnDeviceRuntimeId as O, ServerStampedRuntimeId as S, LocalRuntimeProbe as a, LocalEndpoint as b, LocalModel as c };

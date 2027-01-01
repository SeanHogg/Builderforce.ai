/**
 * On-device model support for the editor surface — a chat turn served by a runtime on
 * the DEVELOPER'S OWN MACHINE (`bfi serve`, Ollama, FreeToken — or Kimi Code, called from
 * this machine) instead of the BuilderForce gateway.
 *
 * The runtime registry, the `local/<runtime>/<model>` ref grammar, the probe, the
 * local-first plan and its failover rule are host-neutral and live in
 * `@seanhogg/builderforce-local-inference`; the shared streamer bound to them (pinned and
 * local-first transports, the non-streaming twin) is brain-embedded's
 * `localFirstTransport`, shared with the Chrome extension. What stays HERE is the
 * editor's binding: which endpoints this machine has (handed in from `gateway.ts`), the
 * memoized capability probe a per-turn route reads, the Kimi rows read off disk, the
 * proxy fence, and the picker rows.
 *
 * This is the DIRECT path, and it is deliberately distinct from the cloud's
 * `direct/ollama-local/default` vendor (`api/.../vendors/ollamaLocal.ts`). That one
 * exists so a CLOUD turn can reach a tenant's private runtime, which the Worker cannot
 * address itself — so it relays through the connected agent host's egress fence. The
 * extension host is a Node process on the same machine as the runtime, so it opens the
 * socket itself. Complementary, not duplicates.
 *
 * Kept free of any `vscode` import so it is unit testable in the harness. The settings
 * READ lives with the other configuration accessors in `gateway.ts`; this module is
 * handed the resolved values.
 */

import {
  bfiServerDetails,
  createLocalRuntimeProber,
  formatLocalModelRef,
  isServableLocalModel,
  localRuntime,
  matchLocalChatEndpoint,
  probeLocalRuntimes,
  type FetchLike,
  type LocalEndpoint,
  type LocalEndpoints,
  type LocalModel,
  type LocalModelUnfit,
  type LocalRuntimeId,
  type LocalRuntimeProbe,
} from "@seanhogg/builderforce-local-inference";
import { MODEL_ARCHITECTURE_UNSUPPORTED } from "@builderforce/model-artifact";
import { hostPageEngines } from "../panels/pageEngineBridge";
import type { KimiCodeModel } from "../auth/kimiCodeInstall";

// Re-exported for the editor modules that already reach the local path through this
// file (the panel's proxy fence, the model-state pin check, the
// model picker). One import site per concern; the definitions are the package's.
export { isLocalModelRef, normalizeLocalBaseUrl } from "@seanhogg/builderforce-local-inference";
export type { LocalEndpoint, LocalModel } from "@seanhogg/builderforce-local-inference";

/** Resolved `builderforce.localModels.*` settings plus discovered installs, built by
 *  `gateway.ts`. Runtimes absent from `endpoints` are simply not offered. */
export interface LocalModelsConfig {
  enabled: boolean;
  /** Restrict automatic inference only. Explicit pins keep their own runtime. */
  engine?: string;
  /** Serve an UNPINNED turn from a capable on-device model first and fail over to the
   *  gateway. Only meaningful while `enabled`; absent = off. */
  localFirst?: boolean;
  freeOnlyFallback?: boolean;
  /** Endpoint per runtime. `kimi-code` appears only when a signed-in install was found;
   *  `bfi-serve` (labelled Synapse) only when one was configured or discovered. An unreachable engine simply
   *  contributes no models — the normal case for a developer running none. */
  endpoints: LocalEndpoints;
  /** Models the Kimi Code install declares. There is no `/v1/models` to probe — Kimi's
   *  catalog is in its own config, already read, window (`max_context_size`) included. */
  kimiCodeModels?: readonly KimiCodeModel[];
  /** The signed-in tenant's own models the host bfi engine serves (`tenantModelRows.ts`),
   *  declared like Kimi's: listed by the platform, never probed. */
  tenantModels?: readonly LocalModel[];
}

/** The global fetch, read at CALL time so a harness that swaps it is honoured. */
export const globalFetch: FetchLike = (input, init) => fetch(input, init);

/**
 * The endpoint `url` belongs to, or null when this machine serves no such endpoint — the
 * destination fence for the webview's host-performed fetch (`llm.fetch` in
 * `localFetchProxy.ts`), which also names the credential that destination takes. The
 * credential never reaches the webview: the HOST attaches the Authorization header.
 */
export function resolveLocalChatEndpoint(
  config: LocalModelsConfig,
  url: string,
): { provider: LocalRuntimeId; endpoint: LocalEndpoint } | null {
  return matchLocalChatEndpoint(config.endpoints, url);
}

/**
 * Every model this machine can serve directly, for the pickers. Probed FRESH (the user
 * opening a picker may have just started a runtime) and without capability cards — a
 * row needs only the id. Kimi's rows come from the install already read.
 */
export async function listLocalModels(config: LocalModelsConfig, fetchImpl: FetchLike = globalFetch): Promise<LocalModel[]> {
  if (!config.enabled) return [];
  const server = config.endpoints["bfi-serve"];
  const [probes, details] = await Promise.all([
    probeLocalRuntimes(fetchImpl, config.endpoints),
    server?.baseUrl.trim() ? bfiServerDetails(fetchImpl, server) : undefined,
  ]);
  if (details) {
    for (const model of probes.find(p => p.provider === "bfi-serve")?.models ?? []) {
      const detail = [details.version, details.device.get(model.model)].filter(Boolean).join(" · ");
      if (detail) model.runtimeDetail = detail;
    }
  }
  return [...probes.flatMap((p) => p.models.filter(isServableLocalModel)), ...declaredLocalModels(config)];
}

/**
 * The rows a `declared` runtime (Kimi Code) contributes — read off its install, never
 * probed, so they are available SYNCHRONOUSLY. The one conversion from the install's model
 * table to a {@link LocalModel}: the picker lists them and a run's window gate reads their
 * `contextTokens` (Kimi's `max_context_size`) — there is no probe that could report it.
 */
export function declaredLocalModels(config: LocalModelsConfig): LocalModel[] {
  const kimi = config.endpoints["kimi-code"]
    ? (config.kimiCodeModels ?? []).map((entry) => ({
        ref: formatLocalModelRef("kimi-code", entry.model),
        provider: "kimi-code" as const,
        model: entry.model,
        label: entry.displayName,
        ...(entry.maxContextSize !== undefined ? { contextTokens: entry.maxContextSize } : {}),
      }))
    : [];
  // The tenant's own models: listed by the platform, served by this host's bfi engine.
  return [...kimi, ...(config.tenantModels ?? [])];
}

/**
 * The probe a local-first ROUTE reads — memoized, because it runs on every turn and the
 * answer changes only when a runtime starts, stops or pulls a model, and with capability
 * cards, because the plan needs to know which models may take a tool turn.
 */
const localFirstProber = createLocalRuntimeProber(globalFetch, { capabilities: true });

export function allowsAutomaticEngine(config: LocalModelsConfig, provider: LocalRuntimeId): boolean {
  return !config.engine || config.engine === "auto" || config.engine === provider;
}

/**
 * The runtimes a local-first route may try, or none while the feature or the mode is off:
 * the HTTP runtimes on this machine, then the page engines the chat webview runs on
 * WebGPU (asked over the bridge — none while no panel is open, never a failure).
 */
export async function probeLocalFirstRuntimes(
  config: LocalModelsConfig,
  pageProbe: () => Promise<LocalRuntimeProbe[]> = () => hostPageEngines.probe(),
): Promise<LocalRuntimeProbe[]> {
  if (!config.localFirst) return [];
  return probeAutomaticRuntimes(config, pageProbe);
}

/** Background device tasks also honor the chosen engine, even with local-first off. */
export async function probeAutomaticRuntimes(
  config: LocalModelsConfig,
  pageProbe?: () => Promise<LocalRuntimeProbe[]>,
): Promise<LocalRuntimeProbe[]> {
  const probes = await probeOnDeviceRuntimes(config, pageProbe);
  return probes.filter(p => allowsAutomaticEngine(config, p.provider));
}

/**
 * Every runtime on this machine that could serve a call, gated only on local models being
 * enabled — the SAME memoized probe the local-first route reads. For work that is local BY
 * DEFINITION (`local_research`), which local-first (a routing choice for unpinned turns)
 * does not govern.
 */
export async function probeOnDeviceRuntimes(
  config: LocalModelsConfig,
  pageProbe: () => Promise<LocalRuntimeProbe[]> = () => hostPageEngines.probe(),
): Promise<LocalRuntimeProbe[]> {
  if (!config.enabled) return [];
  const [http, page] = await Promise.all([
    localFirstProber.probe(Object.fromEntries(Object.entries(config.endpoints).filter(([id]) => localRuntime(id as LocalRuntimeId).onDevice))),
    pageProbe().catch((): LocalRuntimeProbe[] => []),
  ]);
  const probes = [...http, ...page];
  lastOnDevice = probes.flatMap((p) => p.models);
  return probes;
}

/** The models the last on-device probe reported — set by {@link probeOnDeviceRuntimes}. */
let lastOnDevice: readonly LocalModel[] = [];

/**
 * The live windows (Ollama's `num_ctx`, a page engine's context) as the last probe saw
 * them — synchronous, no I/O, for a reader that cannot await (the transport's `window()`).
 * Empty until the first probe settles.
 */
export function lastProbedLocalModels(): readonly LocalModel[] {
  return lastOnDevice;
}

/** The person's words for what the fit says of a tenant model (`localModelLabels.ts` has the editor's). */
export interface LocalRowCopy {
  /** Why an `unsupported` row cannot run here. */
  unsupported(reason: LocalModelUnfit): string;
  /** That a row runs from disk, or may not run at all. */
  disk(readsFromDisk: NonNullable<LocalModel["readsFromDisk"]>): string | undefined;
}

/** For a caller that shows no copy: the reason's code. */
const CODES_ONLY: LocalRowCopy = { unsupported: (reason) => reason, disk: () => undefined };

/**
 * On-device models in the shape the SHARED model-list builder takes — the one conversion
 * between "what the runtimes reported" and "a row in the list", for both the composer's
 * `/` menu and the `Pick Model` QuickPick. An `unsupported` row (a tenant model that cannot
 * run here) is listed with its reason instead of being selectable; one that runs from disk
 * says so beside its runtime.
 */
export function localModelOptions(
  models: readonly LocalModel[],
  copy: LocalRowCopy = CODES_ONLY,
): Array<{ id: string; label: string; runtime: string; unavailable?: string }> {
  return models.map((entry) => ({
    id: entry.ref,
    label: entry.label ?? entry.model,
    runtime: [localRuntime(entry.provider).label, entry.runtimeDetail, entry.readsFromDisk && copy.disk(entry.readsFromDisk)].filter(Boolean).join(" · "),
    ...(entry.state === "unsupported" ? { unavailable: copy.unsupported(entry.reason ?? MODEL_ARCHITECTURE_UNSUPPORTED) } : {}),
  }));
}

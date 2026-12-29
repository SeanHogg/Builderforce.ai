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

import type { MODEL_ARCHITECTURE_UNSUPPORTED } from '@builderforce/model-artifact';
import { formatLocalModelRef } from './ref.js';
import { localAuthHeaders, localModelsUrl, normalizeLocalBaseUrl } from './endpoint.js';
import {
  HTTP_LOCAL_RUNTIMES,
  LOCAL_RUNTIMES,
  localRuntime,
  type LocalEndpoint,
  type LocalEndpoints,
  type LocalRuntimeId,
} from './runtimes.js';

/** The `fetch` shape the package needs — satisfied by the global in every host. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** One model a runtime serves. */
export interface LocalModel {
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
  /** Live runtime metadata for the picker, independent of the stable ref. */
  runtimeDetail?: string;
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
   * `unsupported` = a tenant model the engine cannot load at all (`reason`): listed so the
   * person sees why, never served and never downloaded.
   */
  state?: 'ready' | 'downloadable' | 'downloading' | 'unsupported';
  /** Why an `unsupported` row cannot run. */
  reason?: typeof MODEL_ARCHITECTURE_UNSUPPORTED;
}

/**
 * May this row take a turn NOW? Absent `state` = a runtime that has no notion of one
 * (every HTTP runtime) = servable; otherwise only `ready`. THE filter every consumer of a
 * probe's `models` applies before routing, counting or shadowing by id.
 */
export function isServableLocalModel(m: Pick<LocalModel, 'state'>): boolean {
  return m.state === undefined || m.state === 'ready';
}

/** The runtime's display name for a probed row: for a runtime that serves one
 *  vendor-named model (`labelFromProbe`) the row's own label ("Gemini Nano (Chrome)"),
 *  else the registry's brand label. A multi-model runtime's row label is a MODEL name and
 *  is never used as the runtime's. */
export function localModelLabel(row: Pick<LocalModel, 'label'> | undefined, runtimeId: LocalRuntimeId): string {
  const runtime = localRuntime(runtimeId);
  return (runtime.labelFromProbe && row?.label) || runtime.label;
}

/** One runtime's answer. */
export interface LocalRuntimeProbe {
  provider: LocalRuntimeId;
  endpoint: LocalEndpoint;
  /** Its catalog route answered OK. False = not running / wrong port / refused. */
  reachable: boolean;
  models: LocalModel[];
}

export interface LocalProbeOptions {
  /** Per-request timeout. Default {@link DEFAULT_PROBE_TIMEOUT_MS}. */
  timeoutMs?: number;
  /**
   * Also learn per-model capabilities (one extra localhost call per model on a runtime
   * whose tool support is `probe`). A picker listing rows does not need it; a router
   * deciding whether a model may take a tool turn does.
   */
  capabilities?: boolean;
}

export const DEFAULT_PROBE_TIMEOUT_MS = 2_000;

/** GET/POST JSON with a timeout. Never throws: `undefined` = no usable answer. */
async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<unknown | undefined> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: abort.signal, redirect: 'error' });
    if (!res.ok) return undefined;
    return (await res.json()) as unknown;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** `/v1/models` rows: string ids only (a numeric id is dropped, never pinned as "42"). */
function catalogRows(json: unknown): Array<{ id: string; ownedBy?: string }> {
  const data = (json as { data?: unknown } | undefined)?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((entry) => {
    const { id, owned_by } = (entry ?? {}) as { id?: unknown; owned_by?: unknown };
    if (typeof id !== 'string' || id.length === 0) return [];
    return [{ id, ...(typeof owned_by === 'string' ? { ownedBy: owned_by } : {}) }];
  });
}

/**
 * Ollama's per-model card (`POST /api/show`): `capabilities` (`completion`, `tools`,
 * `embedding`, …), `model_info["<arch>.context_length"]` — the TRAINED window, which
 * only caps the served one ({@link servedWindow}) — and the Modelfile's `num_ctx`
 * (`parameters`), which every request without options loads with. `undefined` = the runtime
 * gave no card (an older Ollama, or an Ollama-compatible server that lacks the route).
 */
export async function ollamaCard(
  fetchImpl: FetchLike,
  endpoint: LocalEndpoint,
  model: string,
  timeoutMs: number,
): Promise<{ capabilities?: string[]; contextTokens?: number; numCtx?: number } | undefined> {
  const json = await fetchJson(
    fetchImpl,
    `${normalizeLocalBaseUrl(endpoint.baseUrl)}/api/show`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...localAuthHeaders(endpoint) },
      body: JSON.stringify({ model, name: model }),
    },
    timeoutMs,
  );
  if (!json || typeof json !== 'object') return undefined;
  const { capabilities, model_info, parameters } = json as { capabilities?: unknown; model_info?: unknown; parameters?: unknown };
  const caps = Array.isArray(capabilities) ? capabilities.filter((c): c is string => typeof c === 'string') : undefined;
  let contextTokens: number | undefined;
  if (model_info && typeof model_info === 'object') {
    for (const [key, value] of Object.entries(model_info as Record<string, unknown>)) {
      if (key.endsWith('.context_length') && typeof value === 'number' && value > 0) contextTokens = value;
    }
  }
  const numCtx = typeof parameters === 'string' ? Number(/^\s*num_ctx\s+(\d+)\s*$/m.exec(parameters)?.[1]) : NaN;
  return {
    ...(caps ? { capabilities: caps } : {}),
    ...(contextTokens ? { contextTokens } : {}),
    ...(numCtx > 0 ? { numCtx } : {}),
  };
}

/**
 * The window Ollama loads a model with when nothing set one (`OLLAMA_CONTEXT_LENGTH`
 * unset, no Modelfile `num_ctx`). A model that is not loaded yet will load with this, so
 * it — not the trained length on the card — is the window a turn may plan on.
 */
const OLLAMA_DEFAULT_CONTEXT_TOKENS = 4_096;

/**
 * The windows Ollama is SERVING right now (`GET /api/ps` → `context_length` per loaded
 * model). The card's `<arch>.context_length` is what the weights were trained for (a
 * 256K Qwen3-Coder), while the runtime truncates a longer prompt to its loaded window
 * without an error — so a plan sized on the card hands it turns it silently mangles.
 */
async function ollamaLoadedWindows(
  fetchImpl: FetchLike,
  endpoint: LocalEndpoint,
  timeoutMs: number,
): Promise<Map<string, number>> {
  const loaded = new Map<string, number>();
  for (const entry of await ollamaLoadedModels(fetchImpl, endpoint, timeoutMs)) {
    if (!entry.contextLength) continue;
    for (const id of entry.ids) loaded.set(id, entry.contextLength);
  }
  return loaded;
}

/** One model Ollama holds resident (`GET /api/ps` row). */
export interface OllamaLoadedModel {
  /** The ids it answers to (`name`, then `model`), first = the one to request it by. */
  ids: string[];
  /** The weights' digest, when reported — a re-pull under the same name changes it. */
  digest?: string;
  /** The window it was loaded with, when reported. */
  contextLength?: number;
  device?: string;
}

/**
 * The models Ollama holds resident right now (`GET /api/ps`) — the ONE reader of that
 * route. Empty when none is loaded or the runtime is not answering. Never loads a model.
 */
export async function ollamaLoadedModels(
  fetchImpl: FetchLike,
  endpoint: LocalEndpoint,
  timeoutMs: number = DEFAULT_PROBE_TIMEOUT_MS,
): Promise<OllamaLoadedModel[]> {
  const json = await fetchJson(
    fetchImpl,
    `${normalizeLocalBaseUrl(endpoint.baseUrl)}/api/ps`,
    { headers: { accept: 'application/json', ...localAuthHeaders(endpoint) } },
    timeoutMs,
  );
  const models = (json as { models?: unknown } | undefined)?.models;
  if (!Array.isArray(models)) return [];
  return models.flatMap((entry): OllamaLoadedModel[] => {
    const { name, model, digest, context_length, device } = (entry ?? {}) as { device?: unknown; name?: unknown; model?: unknown; digest?: unknown; context_length?: unknown };
    const ids = [name, model].filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (ids.length === 0) return [];
    return [{
      ids,
      ...(typeof device === 'string' && /^[a-z0-9 ._()+-]{1,80}$/i.test(device) ? { device } : {}),
      ...(typeof digest === 'string' && digest.length > 0 ? { digest } : {}),
      ...(typeof context_length === 'number' && context_length > 0 ? { contextLength: context_length } : {}),
    }];
  });
}

/**
 * The model Ollama has RESIDENT right now (`GET /api/ps`), or undefined when none is
 * loaded or the runtime is not answering — what the tier-3 logprob port's `warm()` reads
 * (`residentModelTracker`). Asking never loads a model.
 */
export async function ollamaResidentModel(
  fetchImpl: FetchLike,
  endpoint: LocalEndpoint,
  timeoutMs: number = DEFAULT_PROBE_TIMEOUT_MS,
): Promise<string | undefined> {
  const loaded = await ollamaLoadedWindows(fetchImpl, endpoint, timeoutMs);
  return loaded.keys().next().value;
}

/**
 * The window a probed Ollama model will serve OUR requests (OpenAI-compatible, so they
 * carry no `num_ctx`): the Modelfile's `num_ctx` when it sets one — exact, whoever
 * loaded the model — else its loaded window, else the default load window; never past
 * what it was trained for.
 *
 * The loaded window is the server's default only when a request like ours loaded it;
 * another client's `num_ctx` shows here too, and Ollama reloads at the default for our
 * request. No Ollama route reports that default (`OLLAMA_CONTEXT_LENGTH` lives in the
 * server's environment), so this is the closest reading the API allows.
 */
function servedWindow(card: { contextTokens?: number; numCtx?: number }, loaded: number | undefined): number {
  const window = card.numCtx ?? loaded ?? OLLAMA_DEFAULT_CONTEXT_TOKENS;
  return Math.min(window, card.contextTokens ?? window);
}

/**
 * The endpoint with its bearer in hand for a probe. An endpoint whose host resolves the
 * bearer per request (`credential` — an API key read from the OS keychain) is asked once,
 * here; a failed ask probes without one, which the runtime answers as unreachable.
 */
async function withProbeToken(endpoint: LocalEndpoint): Promise<LocalEndpoint> {
  if (endpoint.token || !endpoint.credential) return endpoint;
  const token = await endpoint.credential().catch(() => null);
  return token ? { ...endpoint, token } : endpoint;
}

async function probeRuntime(
  fetchImpl: FetchLike,
  provider: LocalRuntimeId,
  configured: LocalEndpoint,
  options: Required<LocalProbeOptions>,
): Promise<{ probe: LocalRuntimeProbe; ownedBy: Map<string, string | undefined> }> {
  // The probe carries the endpoint as configured: a resolved bearer is used for these calls only.
  const endpoint = await withProbeToken(configured);
  const runtime = localRuntime(provider);
  const ownedBy = new Map<string, string | undefined>();
  const json = await fetchJson(
    fetchImpl,
    localModelsUrl(endpoint.baseUrl),
    { headers: { accept: 'application/json', ...localAuthHeaders(endpoint) } },
    options.timeoutMs,
  );
  if (json === undefined) return { probe: { provider, endpoint: configured, reachable: false, models: [] }, ownedBy };
  const rows = catalogRows(json);
  const loaded = runtime.tools === 'probe' && options.capabilities
    ? await ollamaLoadedWindows(fetchImpl, endpoint, options.timeoutMs)
    : new Map<string, number>();
  const models = await Promise.all(
    rows.map(async ({ id, ownedBy: owner }): Promise<LocalModel | null> => {
      ownedBy.set(id, owner);
      const base: LocalModel = { ref: formatLocalModelRef(provider, id), provider, model: id };
      if (runtime.tools === 'all') return { ...base, tools: true };
      if (runtime.tools === 'unknown' || !options.capabilities) return base;
      const card = await ollamaCard(fetchImpl, endpoint, id, options.timeoutMs);
      if (!card) return base;
      // An embedding-only model cannot hold a conversation at all; offering it for a chat
      // turn is a guaranteed failure.
      if (card.capabilities && !card.capabilities.includes('completion') && card.capabilities.includes('embedding')) {
        return null;
      }
      return {
        ...base,
        ...(card.capabilities?.includes('tools') ? { tools: true } : {}),
        contextTokens: servedWindow(card, loaded.get(id)),
      };
    }),
  );
  return {
    probe: { provider, endpoint: configured, reachable: true, models: models.filter((m): m is LocalModel => m !== null) },
    ownedBy,
  };
}

/**
 * Probe every PROBED runtime that has an endpoint, concurrently (localhost round trips
 * must not queue behind one another). A runtime with a blank or absent endpoint is not
 * contacted at all; a `declared` runtime (Kimi) is the host's to list, and a `page`
 * runtime (the browser's built-in model) has no HTTP surface to ask. Never throws.
 *
 * One de-duplication: a model whose `owned_by` names ANOTHER configured runtime is that
 * runtime's, not this one's — `bfi serve` on the Ollama port must not list each `bfi`
 * model twice (once as `local/ollama/…`, once as `local/bfi-serve/…`; saved `local/synapse/…` refs still resolve). When the owner is
 * not configured the row stays where it was found, so it remains servable.
 */
export async function probeLocalRuntimes(
  fetchImpl: FetchLike,
  endpoints: LocalEndpoints,
  options: LocalProbeOptions = {},
): Promise<LocalRuntimeProbe[]> {
  const resolved: Required<LocalProbeOptions> = {
    timeoutMs: options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS,
    capabilities: options.capabilities ?? false,
  };
  const targets = HTTP_LOCAL_RUNTIMES.filter(
    (r) => r.catalog === 'probe' && (endpoints[r.id]?.baseUrl.trim().length ?? 0) > 0,
  );
  const results = await Promise.all(targets.map((r) => probeRuntime(fetchImpl, r.id, endpoints[r.id]!, resolved)));
  const probed = new Set(targets.map((r) => r.id));
  return results.map(({ probe, ownedBy }) => ({
    ...probe,
    models: probe.models.filter((m) => {
      const stamp = ownedBy.get(m.model);
      const owner = stamp === undefined ? undefined : LOCAL_RUNTIMES.find((r) => r.ownedBy?.includes(stamp));
      return !owner || owner.id === probe.provider || !probed.has(owner.id);
    }),
  }));
}

/**
 * A memoizing prober — the shape a per-turn router wants. Probing on every turn would
 * add a localhost round trip (plus a capability card per model) to each one, and the
 * answer changes only when the user starts, stops or pulls something. Concurrent callers
 * share one in-flight probe; `fresh` forces a re-probe (a picker being opened).
 */
export interface LocalRuntimeProber {
  probe(endpoints: LocalEndpoints, options?: { fresh?: boolean }): Promise<LocalRuntimeProbe[]>;
  invalidate(): void;
}

export function createLocalRuntimeProber(
  fetchImpl: FetchLike,
  config: LocalProbeOptions & { ttlMs?: number; now?: () => number } = {},
): LocalRuntimeProber {
  const ttlMs = config.ttlMs ?? 15_000;
  const now = config.now ?? (() => Date.now());
  let memo: { key: string; at: number; value: Promise<LocalRuntimeProbe[]> } | undefined;
  return {
    probe(endpoints, options = {}) {
      // Keyed on the endpoints (tokens included — this memo is in-process only), so a
      // settings change is a miss rather than a stale answer for the old URL.
      const key = JSON.stringify(LOCAL_RUNTIMES.map((r) => endpoints[r.id] ?? null));
      const at = now();
      if (!options.fresh && memo && memo.key === key && at - memo.at < ttlMs) return memo.value;
      const value = probeLocalRuntimes(fetchImpl, endpoints, config);
      memo = { key, at, value };
      return value;
    },
    invalidate() {
      memo = undefined;
    },
  };
}

/** Read only for the picker. A stopped server or missing metadata never blocks model selection. */
export async function bfiServerDetails(fetchImpl: FetchLike, endpoint: LocalEndpoint) {
  const [raw, loaded] = await Promise.all([
    fetchJson(fetchImpl, `${normalizeLocalBaseUrl(endpoint.baseUrl)}/api/version`,
      { headers: localAuthHeaders(endpoint) }, DEFAULT_PROBE_TIMEOUT_MS),
    ollamaLoadedModels(fetchImpl, endpoint),
  ]);
  const version = (raw as { version?: unknown } | undefined)?.version;
  return {
    version: typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version) ? version : undefined,
    device: new Map(loaded.flatMap(row => row.ids.map(id => [id, row.device] as const))),
  };
}

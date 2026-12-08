/**
 * The pure model-set rules of OpenRouter CONNECTIONS (migration 0382): the connection shape,
 * its limits, and the ref/ordering/ownership derivations the gateway seed and the
 * `/v1/models` picker share. Carved out of `openRouterConnectionService`.
 */
import { withoutRoutePrefix } from '@builderforce/model-catalog';
import type { CatalogModel } from './modelCatalog';

/** Hard ceiling on models per connection. A registration is a curated set the operator
 *  ordered by hand — an unbounded list would compose an unbounded cascade seed. */
export const MAX_MODELS_PER_CONNECTION = 25;
/** Hard ceiling on connections per tenant, for the same reason. */
export const MAX_CONNECTIONS_PER_TENANT = 20;

/** One connection as every non-secret consumer sees it (settings list, routing seed,
 *  model picker). Deliberately carries `hasKey`, never the key. */
export interface OpenRouterConnection {
  id: number;
  label: string;
  /** Bare OpenRouter model ids, in the operator's chosen order. */
  models: string[];
  /** True when the tenant bound their OWN OpenRouter key to this connection. */
  hasKey: boolean;
  /** Shared BYO precedence — LOWER = tried first; `null` = unset. */
  priority: number | null;
}

/**
 * The `openrouter/<id>` route for a bare OpenRouter model id.
 *
 * The prefix is NOT cosmetic. A bare `<org>/<slug>` id such as GPT-4.1 is OpenRouter's `<org>/<slug>`
 * namespace, but `direct/openai/gpt-4.1` is the tenant-keyed direct OpenAI vendor — and the
 * registry's DEFAULT_VENDOR fallback means an unrecognised bare id silently resolves to
 * OpenRouter anyway. Prefixing at the boundary makes the routing explicit for every id,
 * including ones absent from our curated catalog (which is the whole point of a connection:
 * reaching the long tail).
 */
export function connectionModelRef(bareModelId: string): string {
  return `openrouter/${bareModelId}`;
}

/** Strip the `openrouter/` prefix back off — the id OpenRouter itself expects. */
export function bareModelId(ref: string): string {
  return withoutRoutePrefix(ref, 'openrouter/') ?? ref;
}

/**
 * The OpenRouter catalog's context window for a connection model ref, looked up by its bare OpenRouter id
 * ({@link bareModelId}) — only a positive `contextLength` answers; an id the catalog does not carry (the long tail a
 * connection reaches) answers `undefined`. The `/v1/models` picker sends it as the row's `contextWindow`. Pure.
 */
export function connectionModelWindows(catalog: readonly Pick<CatalogModel, 'id' | 'contextLength'>[]): (ref: string) => number | undefined {
  const windows = new Map<string, number>();
  for (const model of catalog) if (model.contextLength > 0) windows.set(model.id, model.contextLength);
  return (ref) => windows.get(bareModelId(ref));
}

/**
 * Every connection's models as dispatchable refs, most-preferred connection first and, within
 * a connection, in the operator's chosen order. De-duped: the same id may appear in two
 * connections, and the HIGHER-priority one must win its seed position (a duplicate later in
 * the chain is dead weight that only lengthens the cascade).
 *
 * THE ordering both the gateway seed and the `/v1/models` picker read, so what we advertise as
 * selectable and what we actually lead with can never disagree.
 */
export function connectionModelRefs(connections: readonly OpenRouterConnection[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const conn of connections) {
    for (const model of conn.models) {
      const ref = connectionModelRef(model);
      if (seen.has(ref)) continue;
      seen.add(ref);
      out.push(ref);
    }
  }
  return out;
}

/**
 * The model refs served by the tenant's OWN OpenRouter key — the subset of
 * {@link connectionModelRefs} whose connection has a key bound.
 *
 * Two consumers, and they must agree: the proxy marks a resolution on one of these `byo`
 * (token cost 0, and exempt from the SHARED-key cooldown keyspace, because a 429 on our key
 * says nothing about the tenant's account), and the vendor resolves the per-model key from the
 * same set. Deriving both from one function is what stops a model being billed as ours while
 * dispatched on theirs, or vice versa.
 */
export function keyedConnectionModelRefs(connections: readonly OpenRouterConnection[]): Set<string> {
  const set = new Set<string>();
  for (const conn of connections) {
    if (!conn.hasKey) continue;
    for (const model of conn.models) set.add(connectionModelRef(model));
  }
  return set;
}

/**
 * Which connection serves a model ref on the tenant's OWN key — the first (highest-priority)
 * keyed connection that lists it, as {@link connectionModelRefs} dedupes. Null for a model no
 * keyed connection claims: it runs on the operator's key, and that key failing is ours to fix.
 */
export function connectionOwnerOf(connections: readonly OpenRouterConnection[]): (modelRef: string) => number | null {
  const owner = new Map<string, number>();
  for (const conn of connections) {
    for (const model of conn.models) {
      const ref = connectionModelRef(model);
      if (!owner.has(ref)) owner.set(ref, conn.hasKey ? conn.id : -1);
    }
  }
  return (ref) => {
    const id = owner.get(ref);
    return id == null || id < 0 ? null : id;
  };
}

/**
 * Move connections with a live auth alert behind the healthy ones and drop their precedence,
 * so the seed tries every healthy account first. DEMOTE, never remove: an alert can be stale
 * the moment the owner re-enters the key, and a removed connection would silently move the
 * funding to the shared pool. Order is otherwise kept.
 */
export function demoteAlertedConnections(
  connections: readonly OpenRouterConnection[],
  alerted: ReadonlySet<number>,
): OpenRouterConnection[] {
  if (alerted.size === 0) return [...connections];
  const healthy = connections.filter((c) => !alerted.has(c.id));
  const broken = connections.filter((c) => alerted.has(c.id)).map((c) => ({ ...c, priority: null }));
  return [...healthy, ...broken];
}

/** Coerce a stored `models` value to a clean string array. JSONB is schema-less at the driver
 *  boundary, and a malformed row must degrade to "no models", never throw on the hot path. */
export function toModelList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is string => typeof m === 'string')
    .map((m) => m.trim())
    .filter(Boolean)
    .slice(0, MAX_MODELS_PER_CONNECTION);
}

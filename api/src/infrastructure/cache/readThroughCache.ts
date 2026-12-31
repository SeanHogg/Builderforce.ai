import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { deferPastResponse } from '../../application/shared/requestScope';
/**
 * The API's read-through cache — a thin adapter over the ONE cache core in
 * `@builderforce/read-through-cache` (L1 in-isolate Map + L2 Workers KV).
 *
 * Use this for read-heavy / expensive paths (DB round-trips, fan-out, stable
 * recomputation) instead of an ad-hoc `Map + TTL` (which never propagates
 * cross-isolate). Pattern: cache on read, invalidate on write. For an unbounded
 * keyspace (e.g. search) fold a version token into the key so old entries age
 * out naturally.
 *
 * The KV binding (`AUTH_CACHE_KV`) is optional — when unbound, every call falls
 * straight through to the loader, so caching is opt-in via wrangler.toml without
 * touching call sites. Do NOT unbind it to cut L2 writes: the cron work-gate
 * (`ops:work-since` and friends) lives on the same namespace and would
 * fail-open every frequent tick. Set `CACHE_L2_KV=false` instead — {@link cacheL2Kv}
 * then passes `undefined` here so L1 still works and L2 is skipped.
 *
 * What is API-specific, and therefore here rather than in the package:
 *   - the binding: every export takes the API `Env` and reads `AUTH_CACHE_KV`;
 *   - error reporting goes through `reportCaughtError`;
 *   - the KV delete retries past KV's one-write-per-second per-key 429
 *     (`retryTransient` + `isKvRateLimit`);
 *   - the shared cache-KEY helpers every writer and reader must agree on.
 *
 * The legacy worker holds its own instance of the same core over the SAME KV
 * namespace, which is what lets `invalidateCached` here drop a verdict the
 * worker cached (see `application/auth/sessionRevocation.ts`).
 */

import type { Env } from '../../env';
import { createReadThroughCache, type CacheTtlOptions, type InvalidateOptions } from '@builderforce/read-through-cache';
import { isKvRateLimit, retryTransient } from '../shared/retryTransient';
import { isDatabaseUnavailable } from '../database/neonAvailability';

const SOURCE = 'infrastructure/cache/readThroughCache.ts';

/** All a cache read or write needs of the environment: the KV binding plus the
 *  L2-off dial. Narrower than `Env`, so a holder of a partial environment (the
 *  LLM proxy's `ProxyEnv`) can use it. */
export type CacheEnv = Pick<Env, 'AUTH_CACHE_KV' | 'CACHE_L2_KV'> | undefined;

/** Values that turn cache L2 off while leaving `AUTH_CACHE_KV` bound for cron. */
const CACHE_L2_OFF = new Set(['false', '0', 'off']);

/**
 * L2 KV for the read-through cache. Returns `undefined` (L1-only) when the
 * namespace is unbound OR when `CACHE_L2_KV` is `false` / `0` / `off`. Cron
 * controls, the work-gate, and other non-cache KV keys keep using
 * `env.AUTH_CACHE_KV` directly — this helper is only for cache L2.
 */
export function cacheL2Kv(env: CacheEnv): Env['AUTH_CACHE_KV'] {
  if (!env?.AUTH_CACHE_KV) return undefined;
  const raw = env.CACHE_L2_KV?.trim().toLowerCase();
  if (raw && CACHE_L2_OFF.has(raw)) return undefined;
  return env.AUTH_CACHE_KV;
}

/** ONE instance = ONE L1 Map for the isolate. */
const cache = createReadThroughCache({
  onError: (error, { operation, ...context }) => {
    reportCaughtError(error, { source: SOURCE, operation: legacyOperationName(operation), context });
  },
  // KV allows one write per second per key, so a burst of writes bumping the
  // SAME version token 429s. "Wait for the TTL" is not an acceptable
  // degradation here: version tokens are stored for 24h (getCacheVersion),
  // so a dropped bump leaves every data key that embedded the old token
  // serving stale reads for a day. Retrying past the per-key window is what
  // makes invalidation actually hold.
  retryDelete: (op) => retryTransient(op, isKvRateLimit),
  // A miss's KV write-back finishes after the response, on the invocation's
  // waitUntil — the caller already has its value, and making it also wait out a KV
  // write put that latency on every cache miss in the API.
  defer: (task) => deferPastResponse(task),
});

/** The reporter's `operation` keeps this module's public names, so dashboards
 *  and alerts keyed on `getOrSetCached` / `invalidateCached` do not go blind. */
function legacyOperationName(operation: string): string {
  switch (operation) {
    case 'getOrSet': return 'getOrSetCached';
    case 'peek': return 'peekCached';
    case 'set': return 'setCached';
    case 'invalidate': return 'invalidateCached';
    default: return operation;
  }
}

/**
 * Return the cached value for `key`, or compute it via `loader`, cache it in
 * both layers, and return it. KV/L1 errors degrade to a direct loader call.
 */
export async function getOrSetCached<T>(
  // Optional by CONTRACT, not by accident: the core already falls through to the
  // loader when there is no KV (unit tests, non-Worker callers). The signature
  // said `Env`, which forced every caller holding an optional env to either
  // assert or drop the cached read entirely.
  env: CacheEnv,
  key: string,
  loader: () => Promise<T>,
  opts?: CacheOpts,
): Promise<T> {
  return cache.getOrSet(cacheL2Kv(env), key, loader, withStaleOnUnavailable(opts));
}

/** `waitMs`: set it, above the loader's longest healthy run, wherever a duplicate load costs money or has
 *  side effects (a model call, a metered API, a write). See `CacheTtlOptions.waitMs`; default 10 s. */
type CacheOpts = { kvTtlSeconds?: number; l1TtlMs?: number; staleOnUnavailableSeconds?: number; waitMs?: number };

/** Carries a loaded value past the cache write: thrown and caught ONLY by {@link getOrSetCachedWhen}. */
class UncachedValue<T> {
  constructor(readonly value: T) {}
}

/**
 * {@link getOrSetCached} that caches a loaded value only when `isCacheable(value)`; any other
 * value is returned to THIS caller and never written to L1 or KV. For a loader whose answer
 * can be a failure or a refusal (a 404, an unreadable upstream) that must not outlive the
 * condition that produced it. A cached hit is returned as-is; a loader that throws still throws.
 */
export async function getOrSetCachedWhen<T>(
  env: CacheEnv,
  key: string,
  loader: () => Promise<T>,
  isCacheable: (value: T) => boolean,
  opts?: CacheOpts,
): Promise<T> {
  try {
    return await getOrSetCached<T>(env, key, async () => {
      const value = await loader();
      if (!isCacheable(value)) throw new UncachedValue(value);
      return value;
    }, opts);
  } catch (error) {
    if (error instanceof UncachedValue) return error.value as T;
    throw error;
  }
}

/** Translate `staleOnUnavailableSeconds` into the core's `staleOnError` — the ONE
 *  place the "database is refusing" predicate is wired in. */
function withStaleOnUnavailable(opts: CacheOpts | undefined): CacheTtlOptions | undefined {
  if (!opts?.staleOnUnavailableSeconds) return opts;
  const { staleOnUnavailableSeconds, ...ttl } = opts;
  return { ...ttl, staleOnError: { ttlSeconds: staleOnUnavailableSeconds, when: isDatabaseUnavailable } };
}

/**
 * How long the auth/gateway reads keep their last-known-good copy for a core-database
 * outage (see `staleOnUnavailableSeconds`). The copy is only SERVED when the loader
 * answers `database_unavailable`; every writer's `invalidateCached` deletes it, so a
 * revoked key or membership is never served stale. Defined once, here.
 */
export const OUTAGE_STALE_TTL_SECONDS = 7 * 24 * 3600;

/**
 * Peek at the cached value for `key` WITHOUT invoking a loader — L1 then L2, no
 * write-back of a freshly-loaded value. Returns null on a miss. Use when a caller
 * must distinguish "cached value present" from "absent" (e.g. an incremental
 * read-modify-write that reconciles from the source only on a cold miss, instead
 * of double-counting against a loader that already includes the new write).
 */
export async function peekCached<T>(
  env: CacheEnv,
  key: string,
  /** Pass the SAME `staleOnUnavailableSeconds` the key was written with: opted-in entries live
   *  under their own KV spelling, which a plain peek never reads. */
  opts?: Pick<CacheOpts, 'staleOnUnavailableSeconds'>,
): Promise<T | null> {
  return cache.peek<T>(cacheL2Kv(env), key, withStaleOnUnavailable(opts));
}

/**
 * Write `value` into both cache layers for `key`. The counterpart to
 * {@link peekCached} — lets a caller persist a derived value it computed itself
 * (e.g. an incrementally-updated routing blob) so the next read hits without a
 * recompute. Best-effort on the KV write.
 */
export async function setCached<T>(
  env: CacheEnv,
  key: string,
  value: T,
  opts?: { kvTtlSeconds?: number; l1TtlMs?: number; staleOnUnavailableSeconds?: number },
): Promise<void> {
  return cache.set(cacheL2Kv(env), key, value, withStaleOnUnavailable(opts));
}

/**
 * Read (or lazily mint) an opaque version token for `versionKey`. Fold the token
 * into data-cache keys (`...:v:${token}`) when the keyspace is unbounded or one
 * write fans out to many dependent keys (e.g. every epic-tree in a project) —
 * bumping the token orphans them all at once instead of enumerating each key.
 *
 * Pass `l1TtlMs` for the short-lived L1 used by chat/unread/board tokens (2 s);
 * omit it to keep the default 30 s isolate cache.
 */
export async function getCacheVersion(
  env: CacheEnv,
  versionKey: string,
  opts?: { l1TtlMs?: number },
): Promise<string> {
  return getOrSetCached(env, `ver:${versionKey}`, async () => crypto.randomUUID(), {
    kvTtlSeconds: 86_400,
    l1TtlMs: opts?.l1TtlMs,
  });
}

/** Bump a version token: the next getCacheVersion mints a fresh one, orphaning
 *  every data key that embedded the previous token (they age out via TTL). */
export async function bumpCacheVersion(env: CacheEnv, versionKey: string): Promise<void> {
  await invalidateCached(env, `ver:${versionKey}`);
}

/** Same as {@link bumpCacheVersion} but never throws — fire-and-forget on a write path. */
export async function bumpCacheVersionSafe(
  env: CacheEnv,
  versionKey: string,
  operation: string,
  context?: Record<string, unknown>,
): Promise<void> {
  await bumpCacheVersion(env, versionKey).catch((error) => {
    reportCaughtError(error, { source: SOURCE, operation, context });
  });
}

/**
 * TEST-ONLY: clear the module-global L1 `Map` so cache-backed tests are
 * order-independent. The L1 layer persists for the life of the isolate, which in
 * a single Vitest worker means one populated key (e.g. `am:recall:1:0:5:q`) can
 * leak an `ok:true` hit into a later test that expected its loader to run. Call
 * this from a shared `beforeEach` (see `api/test/setup.ts`, wired via vitest
 * `setupFiles`) instead of hand-picking collision-free keys per test. No-op for
 * the L2 KV layer — that is per-test bound (usually absent) and never shared.
 */
export function __clearL1CacheForTests(): void {
  cache.clearL1();
}

/** Cache key for a segment-tracker list at a given scope; projectId omitted =
 *  portfolio (`all`). Lives here (not in the route factory) so every writer — the
 *  route CRUD AND non-route writers like the built-in MCP roadmap tools — invalidate
 *  the SAME keys, one format, no drift. */
export function trackerCacheKey(ns: string, tenantId: number, segmentId: string, projectId?: number): string {
  return `tracker:${ns}:t:${tenantId}:s:${segmentId}:p:${projectId ?? 'all'}`;
}

/**
 * The tracker cache keys ONE write touches: the segment's `:all` key plus the project key of the
 * row BEFORE and AFTER the write (null on create / delete), so a row moved between projects clears
 * both lists. The single rule the generic tracker routes and the roadmap post-write step share.
 */
export function trackerCacheKeysForWrite(
  ns: string,
  tenantId: number,
  segmentId: string,
  before: { projectId?: unknown } | null,
  after: { projectId?: unknown } | null,
): string[] {
  const projectIds = new Set<number>();
  for (const row of [before, after]) if (typeof row?.projectId === 'number') projectIds.add(row.projectId);
  return [trackerCacheKey(ns, tenantId, segmentId), ...[...projectIds].map((p) => trackerCacheKey(ns, tenantId, segmentId, p))];
}

/** Cache keys for the diagnostics project-score + tenant-rollup reads (which carry the
 *  remediation-badge state). Shared here so EVERY writer that changes badge inputs — a
 *  diagnostic run (`ToolService.persist`) AND a task status/PR transition
 *  (`taskLifecycle.recordStatusTransition`) — invalidates the SAME keys, so the badge
 *  never lags a PR merge / lane move by the read-through TTL. */
export const projectScoreCacheKey = (tenantId: number, projectId: number): string =>
  `tools:projectscore:tenant:${tenantId}:project:${projectId}`;
export const tenantRollupCacheKey = (tenantId: number): string =>
  `tools:rollup:tenant:${tenantId}`;

/** Version key for the chat↔ticket link-picker typeahead (`/api/brain/tickets/search`).
 *  Tenant-scoped: every ticket-bearing write (task/epic/gap, objective/initiative/
 *  portfolio, roadmap, spec) bumps it so the next search re-loads. The search keyspace
 *  is unbounded (per free-text query), so callers fold this token into the data key
 *  rather than enumerating every query. Paired with a short KV TTL as a backstop for
 *  the write paths that don't yet bump (e.g. some MCP tool writes). */
export function ticketSearchVersionKey(tenantId: number): string {
  return `ticket-search-version:tenant:${tenantId}`;
}

/** Orphan every cached ticket-search page for a tenant. Call from ticket writes.
 *  Best-effort (never throws) so it can be fire-and-forget on a write path. */
export async function bumpTicketSearchVersion(env: Env, tenantId: number): Promise<void> {
  await bumpCacheVersionSafe(env, ticketSearchVersionKey(tenantId), 'bumpTicketSearchVersion');
}

/** Version key for tenant-scoped derivations of the run-outcome ledger
 *  (`run_model_outcomes`): the SFT/DPO training-dataset export, the
 *  fine-tune-vs-base variant-eval comparison, and the run-anomalies lens
 *  (`application/insights/runAnomalyInsights.ts`). Each folds this token into its
 *  cache keys; the run scorer bumps it (via {@link bumpOutcomesVersion}) whenever
 *  a new labeled outcome lands, so a fresh run re-materializes the derived views.
 *  The keyspace (per filter/window/variant) is unbounded, so a version token is
 *  the right invalidation, not key enumeration. */
export function outcomesVersionKey(tenantId: number): string {
  return `outcomes-version:tenant:${tenantId}`;
}

/** Orphan every cached dataset/variant-eval view for a tenant. Call from the run
 *  scorer alongside the learned-routing fold. Best-effort (never throws). */
export async function bumpOutcomesVersion(env: Env, tenantId: number): Promise<void> {
  await bumpCacheVersionSafe(env, outcomesVersionKey(tenantId), 'bumpOutcomesVersion');
}

/**
 * Version key for the PUBLIC canvas API's board listings (`GET /api/v1/boards`).
 *
 * The listing is the read an integration polls, and its keyspace is unbounded
 * (page × limit × status × folder), so a token folded into the key is the right
 * invalidation rather than enumerating every page.
 *
 * It lives here, next to the ticket-search and outcomes tokens, for the reason
 * those do: the writers are not all in one file. A board's listed shape changes
 * from the public item CRUD, from the in-product canvas save, and from the command
 * batch — three writers, one format, no drift.
 *
 * The board's ITEM read is deliberately NOT versioned this way. It is keyed on the
 * board's own `canvas_revision`, which every write already bumps, so it is exact
 * rather than eventually-correct and no writer has to remember anything at all.
 */
export function publicCanvasVersionKey(tenantId: number): string {
  return `public-canvas-version:tenant:${tenantId}`;
}

/** Orphan every cached public board listing for a tenant. Call from every canvas
 *  write. Best-effort (never throws) so it can be fire-and-forget. */
export async function bumpPublicCanvasVersion(env: Env, tenantId: number): Promise<void> {
  await bumpCacheVersionSafe(env, publicCanvasVersionKey(tenantId), 'bumpPublicCanvasVersion');
}

/** Invalidate both cache layers for `key`. Call from every mutation that
 *  changes the cached data so the next read re-loads. */
export async function invalidateCached(env: CacheEnv, key: string, opts?: InvalidateOptions): Promise<void> {
  return cache.invalidate(cacheL2Kv(env), key, opts);
}

/** {@link invalidateCached} for every key in `keys`, concurrently: one list a writer must orphan, never half of it. */
export async function invalidateCachedAll(env: CacheEnv, keys: readonly string[]): Promise<void> {
  await Promise.all(keys.map((key) => invalidateCached(env, key)));
}

/**
 * {@link invalidateCached} that THROWS when the KV delete fails after its retries. For the
 * writers an outage-stale entry's correctness hangs on — a membership removal, a revoked
 * key or session, a plan change: a delete that quietly failed would leave a copy that is
 * served (as last-known-good) for up to {@link OUTAGE_STALE_TTL_SECONDS}. Every other
 * caller keeps the reported-and-swallowed default.
 */
export async function invalidateCachedStrict(env: CacheEnv, key: string): Promise<void> {
  // Strict writers are, by definition, the ones outage-stale (lkg) entries hang on: always clear it.
  // The failure is NOT reported here — it is rethrown, and whoever receives it reports it once.
  return invalidateCached(env, key, { strict: true, lkg: true });
}

/**
 * How long after a revoke the strict delete is repeated. An isolate that began its (pre-revoke)
 * load before the delete can still write its result back to KV just after it; a second delete a
 * couple of seconds later removes that late write, which would otherwise be served as
 * last-known-good for days.
 */
export const LATE_WRITE_RECHECK_MS = 2_000;

/**
 * Strict-delete `key` OFF the request's critical path (the invocation's `waitUntil`, via
 * {@link deferPastResponse}), optionally after `delayMs`. A failure is reported, never swallowed:
 * nothing awaits this, so the report is the only place it can surface.
 */
export function invalidateCachedStrictInBackground(env: CacheEnv, key: string, delayMs = 0): void {
  const task = (async () => {
    if (delayMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    await invalidateCachedStrict(env, key);
  })().catch((error) => {
    reportCaughtError(error, { source: SOURCE, operation: 'invalidateCachedStrictInBackground', context: { delayMs } });
  });
  deferPastResponse(task);
}

/**
 * {@link invalidateCached} options for a key whose reads opt into `staleOnUnavailableSeconds`:
 * also deletes the last-known-good copy. Plain (reported, non-throwing) invalidation.
 */
export const INVALIDATE_WITH_LKG: InvalidateOptions = { lkg: true };

/** Numeric generations used by analytics and reports, distinct from opaque version tokens. */
export async function advanceCacheCounter(env: Env, key: string, current: number): Promise<void> {
  await invalidateCached(env, key);
  await getOrSetCached(env, key, async () => current + 1, { kvTtlSeconds: 86_400 });
}

/** Resolve the version and load from the corresponding immutable cache key. */
export async function versionedRead<T>(env: Env, versionKey: string, key: (version: string) => string,
  load: () => Promise<T>, ttl: { kvTtlSeconds: number; l1TtlMs?: number }): Promise<T> {
  return getOrSetCached(env, key(await getCacheVersion(env, versionKey)), load, ttl);
}

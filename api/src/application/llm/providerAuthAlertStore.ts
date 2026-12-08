import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * The KV-backed store of per-tenant BYO auth alerts: record, load (with history recovery)
 * and clear. Carved out of `providerAuthAlerts`.
 *
 * Scoping: alerts are keyed by TENANT + provider, never globally — one tenant's
 * lapsed ChatGPT plan says nothing about another's. It rides the same
 * `AUTH_CACHE_KV` binding as `cooldownStore` / key-resolution caching under its own
 * `byoauth:` prefix (no second namespace to provision), and degrades to a
 * per-isolate Map when KV is unbound so dev/test behave.
 *
 * Deliberately NOT the cooldown store: a cooldown is a routing decision with a
 * short TTL whose whole job is to expire quietly. An alert is a REMEDIATION notice
 * that must outlive the routing backoff (30 min) so an operator who looks at the
 * settings page hours later still sees why their account went quiet — hence a
 * separate store with its own, much longer, TTL.
 */
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { createIsolateMemo } from '../../infrastructure/cache/isolateMemo';
import { bumpRoutingInputsVersion } from './routingInputsVersion';
import { and, desc, eq, gte } from 'drizzle-orm';
import { buildTransactionalDatabase } from '../../infrastructure/database/connection';
import { llmFailoverLog } from '../../infrastructure/database/schema';
import { vendorForModel } from './vendors';
import type { Env } from '../../env';
// The provider catalog is a LEAF (`llmProviderCatalog`), not `tenantProviderKeyService`.
// Importing the service here would close a cycle: the credential resolver needs THIS
// module so routing can demote a known-broken account, and the constants are built
// eagerly at import, so the cycle deadlocks at module-eval rather than failing loudly.
import { isSupportedProvider, type LlmProvider } from './llmProviderCatalog';
import {
  authAlertsFromFailovers,
  providerForVendor,
  type AuthFailoverLike,
  type ConnectionAuthAlert,
  type ProviderAuthAlert,
} from './providerAuthAlertClassifier';

/** Just the slice of `Env` this module needs — mirrors `CooldownEnv`'s narrowing so
 *  the proxy's `ProxyEnv` and route `Env` are both callable without a cast. */
export interface ProviderAuthAlertEnv {
  AUTH_CACHE_KV?: KVNamespace;
  /** Optional — the HISTORY fallback below reads `llm_failover_log` through
   *  `buildTransactionalDatabase`, which needs one of these bound. Absent (as in most
   *  unit tests) the fallback is skipped and the KV/in-memory path is unchanged. */
  NEON_TRANSACTIONAL_DATABASE_URL?: string;
  NEON_DATABASE_URL?: string;
}

/**
 * How long a recorded rejection keeps prompting. 7 days: long enough that a
 * weekly-cadence operator still sees the notice that explains a quiet account,
 * short enough that a credential fixed out-of-band (a plan renewed, a key rotated
 * elsewhere) stops nagging on its own without needing an explicit dismissal.
 * A successful reconnect clears it eagerly via {@link clearProviderAuthAlert}.
 */
const ALERT_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Short read-through cache on the status endpoint's lookup. The alert changes at
 *  most once per 30-minute vendor cooldown, and the settings drawer re-reads status
 *  on every open + auth-type change, so a 60s window collapses that burst to one KV
 *  read while still surfacing a fresh rejection within a page refresh or two. */
const ALERT_READ_TTL_SECONDS = 60;

/**
 * WHOSE credential an alert is about.
 *
 * A tenant holds two structurally different kinds of rankable account, and both break the
 * same ways. A provider is keyed by its id; an OpenRouter CONNECTION (migration 0382) has no
 * provider row at all — it is keyed by numeric id — so keying this store on `LlmProvider`
 * alone meant a connection whose own `sk-or-…` key was revoked or out of credit raised
 * nothing and its card showed nothing. The tenant only found out when the cascade quietly
 * failed over onto the operator key.
 */
type AuthAlertSubject =
  | { kind: 'provider'; provider: LlmProvider }
  | { kind: 'connection'; connectionId: number };

/**
 * The storage key for one alert subject.
 *
 * The PROVIDER form is unchanged (`byoauth:<tenant>:<provider>`) — widening the keyspace must
 * not orphan alerts already sitting in KV under the old shape. Connections take a
 * `connection:<id>` segment, which can never collide because no provider id contains a colon.
 */
function alertKey(tenantId: number, subject: AuthAlertSubject): string {
  return subject.kind === 'provider'
    ? `byoauth:${tenantId}:${subject.provider}`
    : `byoauth:${tenantId}:connection:${subject.connectionId}`;
}

/** Per-isolate fallback for environments without `AUTH_CACHE_KV` (unit tests, local
 *  dev). Values carry their own expiry because a Map has no TTL. */
const memoryAlerts = createIsolateMemo<AuthAlert>();

/** Either flavour of stored alert. */
type AuthAlert = ProviderAuthAlert | ConnectionAuthAlert;

/** Test seam — drop in-memory alerts between cases. */
export function _resetMemoryProviderAuthAlerts(): void {
  memoryAlerts.clear();
}

/**
 * Persist every auth alert a cascade produced. Never throws: a KV hiccup must not
 * fail (or even slow) a request that already succeeded on another model, so each
 * write is individually swallowed.
 */
export async function recordProviderAuthAlerts(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  failovers: ReadonlyArray<AuthFailoverLike>,
): Promise<void> {
  const alerts = authAlertsFromFailovers(failovers);
  if (alerts.length === 0) return;
  await Promise.all(alerts.map((alert) => recordProviderAuthAlert(env, tenantId, alert)));
}

/**
 * Persist ONE alert. The single write path — {@link recordProviderAuthAlerts} (the
 * dispatch-observed cascade) and the credential probe (`probeByoProvider`, on-demand and
 * from the daily cron) both land here, so the settings page reads one shape regardless of
 * which surface noticed the breakage.
 *
 * Never throws: alerting is advisory and must not fail a request that already succeeded
 * elsewhere, nor abort a cron sweep partway through a tenant list.
 */
export async function recordProviderAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  alert: ProviderAuthAlert,
): Promise<void> {
  return recordAuthAlert(env, tenantId, { kind: 'provider', provider: alert.provider }, alert);
}

/** Persist ONE connection's alert — the connection-shaped twin of
 *  {@link recordProviderAuthAlert}, sharing its store, TTL and never-throws contract. */
export async function recordConnectionAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  alert: ConnectionAuthAlert,
): Promise<void> {
  return recordAuthAlert(env, tenantId, { kind: 'connection', connectionId: alert.connectionId }, alert);
}

async function recordAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  subject: AuthAlertSubject,
  alert: AuthAlert,
): Promise<void> {
  const key = alertKey(tenantId, subject);
  memoryAlerts.set(key, alert, alert.at + ALERT_TTL_SECONDS * 1000);
  // WRITE first, then drop the read-through entry and bump the routing token: a reader
  // that misses in between reloads the stored alert, never a "healthy" it would then
  // cache under the fresh token. The invalidation makes the settings page reflect a fresh
  // rejection on its next poll instead of serving a cached "healthy" for up to a minute;
  // the bump moves every routing cache — the editor's per-role order (`GET
  // /llm/byo-order`) marks this account unhealthy.
  if (env.AUTH_CACHE_KV) {
    try {
      await env.AUTH_CACHE_KV.put(key, JSON.stringify(alert), { expirationTtl: ALERT_TTL_SECONDS });
    } catch (error) { /* alerting is advisory — never surface a storage failure */
      reportCaughtError(error, { source: "application/llm/providerAuthAlerts.ts", operation: "recordProviderAuthAlert" });
    }
  }
  await invalidateCached(env as unknown as Env, key).catch((error) => { /* advisory */
    reportCaughtError(error, { source: "application/llm/providerAuthAlerts.ts", operation: "recordProviderAuthAlert" });
  });
  await bumpRoutingInputsVersion(env as unknown as Env, tenantId);
}

/**
 * Read the live alert for one tenant+provider, or `null` when the account is
 * healthy. Goes through the canonical read-through cache ({@link getOrSetCached})
 * rather than an ad-hoc Map+TTL, so the credential-status endpoint — which the
 * settings drawer re-reads on every open — collapses to one KV read per minute per
 * tenant+provider and shares the same L1/L2 invalidation semantics as every other
 * cached read in the app.
 */
export async function loadProviderAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  provider: LlmProvider,
): Promise<ProviderAuthAlert | null> {
  return loadAuthAlert(
    env, tenantId, { kind: 'provider', provider },
    (parsed): parsed is ProviderAuthAlert => isSupportedProvider((parsed as ProviderAuthAlert).provider),
    // Recovery, not the primary path: only consulted when the store has no entry.
    // A failure to reconstruct degrades to "healthy" — a missing warning is better
    // than a fabricated one, which would demote a working account.
    () => deriveProviderAlertFromHistory(env, tenantId, provider).catch((error) => {
      reportCaughtError(error, { source: "application/llm/providerAuthAlerts.ts", operation: "deriveProviderAlertFromHistory" });
      return null;
    }),
  );
}

/** Read the live alert for ONE OpenRouter connection, or `null` when it is healthy. Same
 *  store, cache window and degradation as the provider read. */
export async function loadConnectionAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  connectionId: number,
): Promise<ConnectionAuthAlert | null> {
  return loadAuthAlert(
    env, tenantId, { kind: 'connection', connectionId },
    (parsed): parsed is ConnectionAuthAlert => typeof (parsed as ConnectionAuthAlert).connectionId === 'number',
  );
}

/**
 * Reconstruct a provider alert from `llm_failover_log` when KV has forgotten it.
 *
 * A KV-only alert is not durable: an eviction (or a Worker that never had the
 * namespace bound) silently forgets that a tenant's credential is broken, and the
 * very next request goes back to LEADING the seed with the dead account. Since
 * 0946 the failover log carries `tenant_id` + `kind`, so the same fact is
 * queryable — and reconstructible.
 *
 * Deliberately NOT the primary path. This runs only on a KV miss, inside
 * `getOrSetCached`, so it costs at most one query per minute per tenant+provider
 * and zero queries on the overwhelmingly common healthy path. It also cannot
 * manufacture an alert out of noise: it looks only at the `auth` CLASS, only
 * within the same 7-day window a stored alert would have lived for, and only for
 * models that resolve to a vendor this provider owns.
 *
 * The reconstructed alert reports `rejected` (the 401 remediation: reconnect the
 * same account) unless the recorded status was 403, which is the `not_entitled`
 * case. `capacity` cannot be recovered — it is inferred from the response BODY,
 * which the log does not keep — so a recovered alert is deliberately conservative:
 * it demotes the account and asks the owner to look, which is right in every case,
 * rather than guessing a remediation the row cannot support.
 */
async function deriveProviderAlertFromHistory(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  provider: LlmProvider,
): Promise<ProviderAuthAlert | null> {
  if (!env.NEON_TRANSACTIONAL_DATABASE_URL && !env.NEON_DATABASE_URL) return null;
  const since = new Date(Date.now() - ALERT_TTL_SECONDS * 1000);
  const db = buildTransactionalDatabase(env as unknown as Env);
  const rows = await db
    .select({ model: llmFailoverLog.model, errorCode: llmFailoverLog.errorCode, createdAt: llmFailoverLog.createdAt })
    .from(llmFailoverLog)
    .where(and(
      eq(llmFailoverLog.tenantId, tenantId),
      eq(llmFailoverLog.kind, 'auth'),
      gte(llmFailoverLog.createdAt, since),
    ))
    .orderBy(desc(llmFailoverLog.createdAt))
    .limit(50);

  // `vendorForModel` is the same resolver dispatch uses, so "which provider did this
  // row belong to" cannot drift from "which provider would have served it".
  const own = rows.find((r) => providerForVendor(vendorForModel(r.model)) === provider);
  if (!own) return null;
  return {
    provider,
    reason: own.errorCode === 403 ? 'not_entitled' : 'rejected',
    status: own.errorCode,
    vendor: vendorForModel(own.model),
    at: own.createdAt.getTime(),
  };
}

async function loadAuthAlert<T extends AuthAlert>(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  subject: AuthAlertSubject,
  // A stored value is validated against the shape the CALLER expects, so a hand-edited or
  // legacy KV entry degrades to "healthy" instead of being handed back mis-typed.
  isValid: (parsed: AuthAlert) => parsed is T,
  /** Last resort when the store has no entry — see `deriveProviderAlertFromHistory`. */
  recover?: () => Promise<T | null>,
): Promise<T | null> {
  const key = alertKey(tenantId, subject);
  return getOrSetCached<T | null>(
    env as unknown as Env,
    key,
    async () => {
      if (env.AUTH_CACHE_KV) {
        try {
          const raw = await env.AUTH_CACHE_KV.get(key);
          if (raw) {
            const parsed = JSON.parse(raw) as AuthAlert;
            if (isValid(parsed)) return parsed;
          }
          return (await recover?.()) ?? null;
        } catch (error) { /* fall through to the in-memory copy */
          reportCaughtError(error, { source: "application/llm/providerAuthAlerts.ts", operation: "loadAuthAlert" });
        }
      }
      const local = memoryAlerts.get(key);
      if (local) return isValid(local) ? local : null;
      return (await recover?.()) ?? null;
    },
    { kvTtlSeconds: ALERT_READ_TTL_SECONDS },
  );
}

/**
 * Drop a provider's alert — called when the tenant reconnects or removes the
 * credential, so the prompt disappears immediately instead of lingering for the
 * remainder of its TTL and telling the operator to redo work they just did.
 */
export async function clearProviderAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  provider: LlmProvider,
): Promise<void> {
  return clearAuthAlert(env, tenantId, { kind: 'provider', provider });
}

/** Drop ONE connection's alert — on a successful probe, or when the registration is edited
 *  or removed, so a fixed connection stops warning about work the operator just did. */
export async function clearConnectionAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  connectionId: number,
): Promise<void> {
  return clearAuthAlert(env, tenantId, { kind: 'connection', connectionId });
}

async function clearAuthAlert(
  env: ProviderAuthAlertEnv,
  tenantId: number,
  subject: AuthAlertSubject,
): Promise<void> {
  const key = alertKey(tenantId, subject);
  memoryAlerts.delete(key);
  // Deliberately NOT bumping the routing token (`bumpRoutingInputsVersion`) here: this
  // runs after EVERY successful BYO completion (`clearProviderAuthAlertAfterByoSuccess`),
  // and a version bump per completion would make every cache keyed on it useless. A
  // cleared alert reaches the editor's order within its short TTL; a reconnect or removal
  // moves the token through the provider-row write.
  await invalidateCached(env as unknown as Env, key).catch((error) => { /* advisory */
    reportCaughtError(error, { source: "application/llm/providerAuthAlerts.ts", operation: "clearProviderAuthAlert" });
  });
  if (!env.AUTH_CACHE_KV) return;
  try { await env.AUTH_CACHE_KV.delete(key); } catch (error) { /* advisory */
    reportCaughtError(error, { source: "application/llm/providerAuthAlerts.ts", operation: "clearProviderAuthAlert" });
  }
}

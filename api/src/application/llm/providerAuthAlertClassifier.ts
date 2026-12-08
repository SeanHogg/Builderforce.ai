/**
 * Classify an upstream failure into an owner-actionable BYO auth alert — the pure half of
 * `providerAuthAlerts` (no I/O, no env). Carved out of it.
 */
import { CODEX_AUTH_MARKER } from './vendors/openaiCodex';
import { CAPACITY_LIMIT_MARKER, isCapacityLimitBody } from './vendors';
import {
  providerForVendor as providerForVendorId,
  type LlmProvider,
} from './llmProviderCatalog';

export type ProviderAuthAlertReason = 'not_entitled' | 'rejected' | 'capacity' | 'unresolved';

/** An alert about ONE named OpenRouter connection. Same fields as a provider alert minus the
 *  provider id, which a connection does not have — `vendor` is always `openrouter`. */
export interface ConnectionAuthAlert {
  connectionId: number;
  reason: ProviderAuthAlertReason;
  status: number;
  vendor: string;
  at: number;
}

export interface ProviderAuthAlert {
  provider: LlmProvider;
  /** Which remediation to show. `not_entitled` = the account authenticated but the
   *  plan doesn't cover this surface (the Codex 403 case) — reconnecting a DIFFERENT
   *  account or upgrading the plan is the fix. `rejected` = the credential itself was
   *  refused (401, expired/revoked token, rotated key) — reconnect the same account.
   *  `capacity` = the credential is valid but the ACCOUNT is out of budget (spend cap /
   *  no credits) — top up, don't reconnect. `unresolved` = the stored credential could
   *  not even be decrypted or refreshed ({@link ByoUnresolvedReason}), so nothing was
   *  ever sent upstream; only the daily probe can observe this. */
  reason: ProviderAuthAlertReason;
  /** Upstream HTTP status that produced the alert (401 / 403 / 429-capacity), or `0`
   *  when the credential failed before any request was made (`unresolved`). */
  status: number;
  /** The gateway vendor that was rejected — `openai-codex` vs `openai` matters to
   *  the operator ("your ChatGPT subscription" vs "your OpenAI API key"). */
  vendor: string;
  /** Epoch-ms of the most recent rejection. */
  at: number;
}

/** The BYO provider a gateway vendor belongs to, or `null` when the vendor is not
 *  something a tenant can connect (an operator-pool vendor like `openrouter`).
 *  Re-exported from the provider catalog so this module stays the one place callers
 *  reach for alert-shaped questions, while the mapping itself has one definition. */
export const providerForVendor = providerForVendorId;

/** Minimal shape this module reads off a `FailoverEvent` — declared structurally so
 *  the alert layer doesn't drag the whole proxy result type into route code. The
 *  normalised `kind` is deliberately NOT read: {@link providerAlertFromFailure} keys off
 *  the raw status + detail so a capacity failure (which arrives as a rate-limit kind)
 *  isn't filtered out before it can be classified. */
export interface AuthFailoverLike {
  vendor: string;
  code: number;
  detail?: string;
  /** The model ref that failed — names WHICH OpenRouter connection a failure belongs to. */
  model?: string;
}

/**
 * THE classifier: does one upstream failure mean the tenant's connected account needs
 * attention, and which remediation? `null` = no, don't prompt.
 *
 * PURE — no I/O, no env — so it is unit-testable without KV or a live upstream, and so
 * callers can decide whether a write is needed at all before paying for one. Shared by
 * the dispatch-observed path ({@link authAlertsFromFailovers}) and the daily/on-demand
 * credential probe ({@link probeByoProvider}), so a failure classified as "broken" in a
 * background run is classified identically when a request hits it, and the settings page
 * can never disagree with the email.
 *
 * Rules:
 *  - only vendors that map to a CONNECTABLE provider count — an operator-pool key
 *    failing auth is our problem, not something the tenant can fix from settings;
 *  - a spend-cap / out-of-credits failure ({@link CAPACITY_LIMIT_MARKER}), including
 *    xAI's raw "weekly limit" 403 wording, is `capacity`:
 *    the credential is fine, so telling the owner to reconnect would be wrong advice.
 *    It is checked FIRST because it rides on a 429/400 that the gates below would
 *    otherwise misroute (mirrors `cooldownStore.classifyFailure`);
 *  - a Codex entitlement 403 ({@link CODEX_AUTH_MARKER}) — or any 403 — is
 *    `not_entitled`: the account authenticated but isn't allowed on this surface;
 *  - a 401 is `rejected`: the credential itself was refused;
 *  - everything else (429 without the capacity marker, 5xx, timeouts, 400 schema
 *    errors) returns `null`. A transient blip must never nag an owner to reconnect a
 *    working account, and it must never fire the "your integration stopped working"
 *    email — that is the same email-quiet rule the vendor-health cron follows.
 */
export function providerAlertFromFailure(
  vendor: string,
  status: number,
  detail?: string,
  now: number = Date.now(),
): ProviderAuthAlert | null {
  const provider = providerForVendor(vendor);
  if (!provider) return null;
  const reason = authAlertReason(status, detail);
  if (!reason) return null;
  return { provider, reason, status, vendor, at: now };
}

/**
 * The REASON half of the classification, with no opinion about whose credential failed.
 *
 * Split out because an OpenRouter connection fails in exactly these ways and yet
 * {@link providerForVendor} returns null for `openrouter` — correctly, since no settings card
 * connects "OpenRouter the provider". Sharing the rules (rather than re-deriving them for the
 * connection surface) is what stops a revoked connection key being called `rejected` on one
 * surface and `not_entitled` on the other.
 */
export function authAlertReason(status: number, detail?: string): ProviderAuthAlertReason | null {
  const text = (detail ?? '').toLowerCase();
  return text.includes(CAPACITY_LIMIT_MARKER.toLowerCase()) || isCapacityLimitBody(text) ? 'capacity'
    : text.includes(CODEX_AUTH_MARKER) || status === 403 ? 'not_entitled'
    : status === 401 ? 'rejected'
    : null;
}

/** The same classification for ONE OpenRouter connection. `null` = a transient blip that must
 *  not paint the card or mail anyone, exactly as on the provider path. */
export function connectionAlertFromFailure(
  connectionId: number,
  vendor: string,
  status: number,
  detail?: string,
  now: number = Date.now(),
): ConnectionAuthAlert | null {
  const reason = authAlertReason(status, detail);
  if (!reason) return null;
  return { connectionId, reason, status, vendor, at: now };
}

/**
 * Project a cascade's failover events onto the BYO providers that need attention.
 *
 * Deduped per provider, keeping the FIRST occurrence — the cascade walks the tenant's
 * accounts in precedence order, so the first failure is the highest-precedence account,
 * i.e. the one worth naming. Classification itself lives in
 * {@link providerAlertFromFailure}; this function is only the projection + dedupe.
 */
export function authAlertsFromFailovers(
  failovers: ReadonlyArray<AuthFailoverLike>,
  now: number = Date.now(),
): ProviderAuthAlert[] {
  const byProvider = new Map<LlmProvider, ProviderAuthAlert>();
  for (const f of failovers) {
    const alert = providerAlertFromFailure(f.vendor, f.code, f.detail, now);
    if (!alert || byProvider.has(alert.provider)) continue;
    byProvider.set(alert.provider, alert);
  }
  return [...byProvider.values()];
}

/**
 * Project a cascade's failovers onto the tenant's OpenRouter CONNECTIONS that need
 * attention — the connection twin of {@link authAlertsFromFailovers}, deduped per
 * connection, first occurrence kept.
 *
 * Before this only the daily probe ever alerted a connection, so a revoked connection key
 * kept leading every request between sweeps: VS Code chat #6 spent ~1,770 attempts in one
 * night on three models of a connection that answered 401 every time. `connectionOf` maps a
 * failed model ref to the connection that serves it on the tenant's OWN key, or null — a
 * keyless connection runs on the operator's key, whose failure is not the owner's to fix.
 */
export function connectionAuthAlertsFromFailovers(
  failovers: ReadonlyArray<AuthFailoverLike>,
  connectionOf: (modelRef: string) => number | null,
  now: number = Date.now(),
): ConnectionAuthAlert[] {
  const byConnection = new Map<number, ConnectionAuthAlert>();
  for (const f of failovers) {
    const connectionId = f.model ? connectionOf(f.model) : null;
    if (connectionId == null || byConnection.has(connectionId)) continue;
    const alert = connectionAlertFromFailure(connectionId, f.vendor, f.code, f.detail, now);
    if (alert) byConnection.set(connectionId, alert);
  }
  return [...byConnection.values()];
}

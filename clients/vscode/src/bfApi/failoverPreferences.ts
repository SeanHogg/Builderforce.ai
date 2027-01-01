import type * as vscode from "vscode";
import { createByoPreference, DEFAULT_FAILOVER_SETTINGS, parseFailoverSettings, type FailoverSettings } from "@seanhogg/builderforce-brain-embedded";
import { logLine } from "../diagnostics/errorReporter";
import { messageOf } from "../shared/messageOf";
import { sessionIdentityKey } from "./sessionIdentity";
import { readFailureKind } from "../platform/policyReadFailure";
import { authed } from "./transport";

/**
 * PRD 51 D3: the person's failover preference ("Auto-select another model on failover" and
 * their ordered failover list). ONE per-user value, stored on the account's Brain
 * preferences (`/api/account/brain-preferences`) and read by the web chat and this
 * extension alike. Unreadable (signed out, offline) = the default: off, empty list.
 */
const PATH = "/api/account/brain-preferences";

let onPool: ((identity: string, enabled: boolean) => void) | undefined;
let orders: ReturnType<typeof createByoPreference> | undefined;

export function bindByoOrders(ctx: vscode.ExtensionContext, allowed: () => boolean, onCloudPool: (identity: string, enabled: boolean) => void): () => Promise<void> {
  onPool = onCloudPool;
  orders = createByoPreference({
    scope: () => {
      const identity = sessionIdentityKey();
      return /^[0-9]+:.+/.test(identity) ? identity : undefined;
    },
    read: (key) => ctx.workspaceState.get(key),
    write: (key, value) => ctx.workspaceState.update(key, value),
    unreachable: (error) => readFailureKind(error) === "unreachable" || (error instanceof Error && error.message === "platform_send_disabled"),
    async send(byoVendors) {
      if (!allowed()) throw new Error("platform_send_disabled");
      const result = await authed(ctx.secrets, PATH, {
        method: "PUT", asTenant: Number(sessionIdentityKey().split(":")[0]), body: JSON.stringify({ byoVendors }),
      });
      if (!result) throw new Error("not_signed_in");
      invalidateFailoverCache();
    },
  });
  return () => orders!.retry();
}

/** How long a read stays good: a run reads it every time, the person changes it rarely. */
export const FAILOVER_CACHE_TTL_MS = 60_000;

/** The cache belongs to ONE identity (tenant + user): another workspace or person never sees it. */
let cachedFor: string | undefined;
let cached: FailoverSettings | undefined;
let freshUntil = 0;

/** The value held for the identity acting NOW; a value cached under another identity is not this person's. */
function lastKnown(): FailoverSettings | undefined {
  if (cachedFor === sessionIdentityKey() && cached) return cached;
  const byoVendors = orders?.cached();
  return byoVendors?.length ? { ...DEFAULT_FAILOVER_SETTINGS, byoVendors } : undefined;
}

function remember(settings: FailoverSettings, identity = sessionIdentityKey()): FailoverSettings {
  cachedFor = identity;
  cached = settings;
  freshUntil = Date.now() + FAILOVER_CACHE_TTL_MS;
  return settings;
}

/** The last value read or written for THIS identity, however old; undefined before the first read. For a bounded wait that timed out. */
export function lastKnownFailoverSettings(): FailoverSettings | undefined {
  return lastKnown();
}

/** Forget what was read (a save changed it): the next read goes to the server. The last value is kept for fallbacks. */
export function invalidateFailoverCache(): void {
  freshUntil = 0;
}

/** Test seam: forget everything, including the last value. */
export function resetFailoverCache(): void {
  cached = undefined;
  cachedFor = undefined;
  freshUntil = 0;
}

/**
 * The settings as the server holds them. THROWS when they cannot be read (signed out, offline, HTTP
 * error), so the webview's failover control can show the read error instead of a made-up OFF.
 */
export async function fetchFailoverSettings(secrets: vscode.SecretStorage): Promise<FailoverSettings> {
  // The identity the read STARTED under: a switch during the fetch must not file this answer under the new one.
  const identity = sessionIdentityKey();
  const request = orders?.beginRead();
  const scope = request?.id;
  try {
    const r = await authed<{ preferences?: { modelSelection?: { mode?: string } } }>(secrets, PATH);
    const known = lastKnown();
    if (!r && identity === sessionIdentityKey() && known) return known;
    const settings = parseFailoverSettings(r?.preferences);
    if (r && scope) onPool?.(identity, r.preferences?.modelSelection?.mode === "byo_pool");
    if (scope && orders && r) {
      await orders.refresh(request, settings.byoVendors);
      if (scope === orders.scope()) settings.byoVendors = orders.cached();
    }
    return remember(settings, identity);
  } catch (error) {
    const known = lastKnown();
    if (known && identity === sessionIdentityKey() && readFailureKind(error) === "unreachable") return known;
    throw error;
  }
}

/** The settings with a patch the server accepted applied over the last known value (the re-read after a save failed). */
export function applyFailoverPatch(patch: Partial<FailoverSettings>): FailoverSettings {
  return remember({ ...(lastKnown() ?? DEFAULT_FAILOVER_SETTINGS), ...patch });
}

/** The run path's read: cached for {@link FAILOVER_CACHE_TTL_MS}, and NEVER throws — it falls to the last known value, else the default. */
export async function readFailoverSettings(secrets: vscode.SecretStorage): Promise<FailoverSettings> {
  const known = lastKnown();
  if (known && Date.now() < freshUntil) return known;
  try {
    return await fetchFailoverSettings(secrets);
  } catch (error) {
    // Signed out / offline: the last known value of THIS identity (else the default) stands, but the unread
    // preference is REPORTED, never skipped — a run that stops with the remedy banner must be explainable from the log.
    logLine(`[failover] preference unreadable, using the last known value or the default (off, empty): ${messageOf(error)}`);
    return lastKnown() ?? DEFAULT_FAILOVER_SETTINGS;
  }
}

/**
 * The keys of a `failover.set` message that are really failover keys. Only what the person
 * CHANGED is sent on, so a stale panel never overwrites a value another surface just saved.
 */
export function failoverPatchOf(msg: unknown): Partial<FailoverSettings> {
  const body = msg && typeof msg === "object" ? (msg as Record<string, unknown>) : {};
  const parsed = parseFailoverSettings(body);
  return {
    ...("autoSelectOnFailover" in body ? { autoSelectOnFailover: parsed.autoSelectOnFailover } : {}),
    ...("byoVendors" in body ? { byoVendors: parsed.byoVendors ?? [] } : {}),
    ...("failoverModels" in body ? { failoverModels: parsed.failoverModels } : {}),
  };
}

/** A PARTIAL save: the server keeps every field the patch omits. */
export async function writeFailoverSettings(secrets: vscode.SecretStorage, patch: Partial<FailoverSettings>): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  try {
    if (orders?.scope() && patch.byoVendors) {
      const identity = sessionIdentityKey();
      const { byoVendors, ...rest } = patch;
      await orders.save(byoVendors);
      if (identity !== sessionIdentityKey()) return;
      applyFailoverPatch({ byoVendors: orders.cached() });
      if (!Object.keys(rest).length) return;
      patch = rest;
    }
    await authed(secrets, PATH, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
  } finally {
    // Saved or not, what the server holds is no longer what was cached.
    invalidateFailoverCache();
  }
}

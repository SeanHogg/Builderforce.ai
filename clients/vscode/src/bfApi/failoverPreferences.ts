import type * as vscode from "vscode";
import { DEFAULT_FAILOVER_SETTINGS, parseFailoverSettings, type FailoverSettings } from "@seanhogg/builderforce-brain-embedded";
import { logLine } from "../diagnostics/errorReporter";
import { messageOf } from "../shared/messageOf";
import { sessionIdentityKey } from "./sessionIdentity";
import { authed } from "./transport";

/**
 * PRD 51 D3: the person's failover preference ("Auto-select another model on failover" and
 * their ordered failover list). ONE per-user value, stored on the account's Brain
 * preferences (`/api/account/brain-preferences`) and read by the web chat and this
 * extension alike. Unreadable (signed out, offline) = the default: off, empty list.
 */
const PATH = "/api/account/brain-preferences";

/** How long a read stays good: a run reads it every time, the person changes it rarely. */
export const FAILOVER_CACHE_TTL_MS = 60_000;

/** The cache belongs to ONE identity (tenant + user): another workspace or person never sees it. */
let cachedFor: string | undefined;
let cached: FailoverSettings | undefined;
let freshUntil = 0;

/** The value held for the identity acting NOW; a value cached under another identity is not this person's. */
function lastKnown(): FailoverSettings | undefined {
  return cachedFor === sessionIdentityKey() ? cached : undefined;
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
  const r = await authed<{ preferences?: unknown }>(secrets, PATH);
  return remember(parseFailoverSettings(r?.preferences), identity);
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
    ...("failoverModels" in body ? { failoverModels: parsed.failoverModels } : {}),
  };
}

/** A PARTIAL save: the server keeps every field the patch omits. */
export async function writeFailoverSettings(secrets: vscode.SecretStorage, patch: Partial<FailoverSettings>): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  try {
    await authed(secrets, PATH, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
  } finally {
    // Saved or not, what the server holds is no longer what was cached.
    invalidateFailoverCache();
  }
}

import type * as vscode from "vscode";
import { DEFAULT_FAILOVER_SETTINGS, parseFailoverSettings, type FailoverSettings } from "@seanhogg/builderforce-brain-embedded";
import { authed } from "./transport";

/**
 * PRD 51 D3: the person's failover preference ("Auto-select another model on failover" and
 * their ordered failover list). ONE per-user value, stored on the account's Brain
 * preferences (`/api/account/brain-preferences`) and read by the web chat and this
 * extension alike. Unreadable (signed out, offline) = the default: off, empty list.
 */
const PATH = "/api/account/brain-preferences";

export async function readFailoverSettings(secrets: vscode.SecretStorage): Promise<FailoverSettings> {
  try {
    const r = await authed<{ preferences?: unknown }>(secrets, PATH);
    return parseFailoverSettings(r?.preferences);
  } catch {
    return DEFAULT_FAILOVER_SETTINGS;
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
  await authed(secrets, PATH, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
}

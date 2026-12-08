import type * as vscode from "vscode";
import { authed } from "./transport";

/**
 * PRD 51 D1: "Show execution steps" - ONE per-user choice, stored on the account's Brain preferences
 * (`/api/account/brain-preferences`) and read by the web chat, the Canvas and this extension alike.
 * The account stores only an explicit OFF, so an absent value means "never chosen" (the surface's default
 * stands: ON) - which is why the read answers `undefined`, never a made-up `true`.
 */
const PATH = "/api/account/brain-preferences";

/** The choice as the server holds it; `undefined` = never chosen. THROWS when unreadable (signed out, offline, HTTP error). */
export async function fetchExecutionStepsPreference(secrets: vscode.SecretStorage): Promise<boolean | undefined> {
  const r = await authed<{ preferences?: { showExecutionSteps?: unknown } }>(secrets, PATH);
  const value = r?.preferences?.showExecutionSteps;
  return typeof value === "boolean" ? value : undefined;
}

/** A PARTIAL save of ONLY this key: the server keeps every field the patch omits. */
export async function writeExecutionStepsPreference(secrets: vscode.SecretStorage, show: boolean): Promise<void> {
  await authed(secrets, PATH, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showExecutionSteps: show }) });
}

/** The choice an `executionSteps.set` message carries, or null when it carries none (not a boolean). */
export function executionStepsOf(msg: unknown): boolean | null {
  const body = msg && typeof msg === "object" ? (msg as Record<string, unknown>) : {};
  return typeof body.showExecutionSteps === "boolean" ? body.showExecutionSteps : null;
}

/**
 * WHY the selected workspace is parked. The session (`session.ts`) parks workspace writes when
 * re-scoping the editor key's token to the selected workspace fails and the base token (the
 * key's own tenant) is handed back instead; this module is the ONE record of the reason, so the
 * transport's error, the policy-read classifier, the webview gate and the diagnostics report all
 * say the same thing instead of a bare "can't be reached".
 *
 * Plain state, no editor API: `session.ts` writes it, everything else reads it.
 */

import type { WorkspaceTokenFailureCause } from "@builderforce/device-auth";

/**
 *   unreachable          the server did not answer (network error, timeout, 5xx / 429 / 408): retried automatically.
 *   editor_key_required  the key cannot act in another workspace: only a fresh sign-in can.
 *   invalid_response     the server answered with something that is not a workspace token.
 *   sign_in_required     the session was refused (401 / stale) and could not be refreshed: only a fresh sign-in can.
 */
export type WorkspaceParkReason = "unreachable" | "editor_key_required" | "invalid_response" | "sign_in_required";

export interface WorkspacePark {
  /** The workspace the person selected, which requests cannot act in. */
  tenantId: number;
  /** The tenant the editor key (and so the base token) acts as. */
  keyTenantId: number;
  reason: WorkspaceParkReason;
  /** The HTTP status when the server answered. */
  status?: number;
  /** When the park began (epoch ms); unchanged while the same park is re-recorded. */
  since: number;
}

let current: WorkspacePark | undefined;
const listeners: Array<(park: WorkspacePark | undefined) => void> = [];

/** The park in force, or undefined when the selected workspace can be acted in. */
export function workspacePark(): WorkspacePark | undefined {
  return current;
}

/** Called whenever the park is set, changed or cleared. Re-recording an identical park does NOT fire. */
export function onWorkspaceParkChange(listener: (park: WorkspacePark | undefined) => void): () => void {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
  };
}

function emit(): void {
  for (const listener of listeners) listener(current);
}

const sameCause = (a: WorkspacePark, b: Omit<WorkspacePark, "since">): boolean =>
  a.tenantId === b.tenantId && a.keyTenantId === b.keyTenantId && a.reason === b.reason && a.status === b.status;

/** Record why the workspace is parked. A repeat of the same park keeps its `since` and stays quiet. */
export function recordWorkspacePark(park: Omit<WorkspacePark, "since">, now: number = Date.now()): void {
  if (current && sameCause(current, park)) return;
  current = { ...park, since: now };
  emit();
}

/** The workspace can be acted in again (or the selection that was parked is gone). */
export function clearWorkspacePark(): void {
  if (!current) return;
  current = undefined;
  emit();
}

/** Statuses that mean "the server is down or busy — try again": everything else is an unexpected answer. */
const RETRYABLE_STATUS = (status: number): boolean => status >= 500 || status === 429 || status === 408;

/** Map how a re-scope came back `unavailable` to the park reason. */
export function parkReasonOfUnavailable(failure: { cause: WorkspaceTokenFailureCause; status?: number }): WorkspaceParkReason {
  if (failure.cause === "network") return "unreachable";
  // A refused session that a refresh could not renew is a SIGN-IN problem, never "retrying automatically".
  if (failure.cause === "unauthorized") return "sign_in_required";
  if (failure.cause === "http" && failure.status !== undefined && RETRYABLE_STATUS(failure.status)) return "unreachable";
  return "invalid_response";
}

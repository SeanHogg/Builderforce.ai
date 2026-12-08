/**
 * The "workspace parked" facts of a diagnostics capture — the ONE place that words them.
 *
 * A host that re-scopes its editor token to the person's selected workspace can fail to do so and
 * fall back to the key's own tenant; every request for the selected workspace is then NOT SENT
 * (it would 403). The person cannot paste logs, so the copied report must carry WHY. This module
 * owns the plain shape the host fills in and the two renderings of it: the workspace line and the
 * Signals entry (`chatDiagnostics.ts` calls them; it states none of this itself).
 */

/** Why the workspace is parked. Plain strings so a host (VS Code) types against it without importing us. */
export type ChatDiagnosticsWorkspaceParkReason = 'unreachable' | 'editor_key_required' | 'invalid_response' | 'sign_in_required';

export interface ChatDiagnosticsWorkspacePark {
  /** The workspace the person selected, which requests cannot act in. */
  tenantId: number | string;
  /** The tenant the host's credential (and so its token) acts as. */
  keyTenantId: number | string;
  reason: ChatDiagnosticsWorkspaceParkReason;
  /** The HTTP status when the server answered. */
  status?: number;
  /** When the park began (epoch ms). */
  since: number;
}

/**
 * Is this capture a run refused by a parked workspace? A park AND a conversation error: the park is why
 * requests were not sent, the error is the run that failed. The ONE predicate every report builder reads
 * (`BrainDiagnosticsContext.workspaceParked`), so the JSON and the human report cannot disagree.
 */
export function isWorkspaceParkedRun(diagnostics: { workspacePark?: ChatDiagnosticsWorkspacePark | null } | null | undefined, conversationError: string | null | undefined): boolean {
  return !!diagnostics?.workspacePark && !!conversationError?.trim();
}

const isoOf = (since: number): string => {
  const date = new Date(since);
  return Number.isNaN(date.getTime()) ? String(since) : date.toISOString();
};

const httpSuffix = (park: ChatDiagnosticsWorkspacePark): string => (park.status !== undefined ? ` (HTTP ${park.status})` : '');

/** The "Workspace tenant (selected)" line for a parked workspace. */
export function workspaceParkLine(park: ChatDiagnosticsWorkspacePark): string {
  return `- Workspace tenant (selected): #${park.tenantId} — PARKED since ${isoOf(park.since)}: ${park.reason}${httpSuffix(park)}; key acts as #${park.keyTenantId}, so requests for #${park.tenantId} are not sent`;
}

/** The Signals entry: what it means and the remedy. */
export function workspaceParkSignal(park: ChatDiagnosticsWorkspacePark): string {
  const effect = `every platform request for workspace #${park.tenantId} (identity, tool catalog, policy gates, chat turns) is refused before it is sent, so the panel shows no tools and runs fail`;
  if (park.reason === 'editor_key_required') {
    return `⚠️ Workspace #${park.tenantId} is PARKED: the editor key only acts in its own workspace (#${park.keyTenantId})${httpSuffix(park)}, so ${effect}. REMEDY: sign in again to work in #${park.tenantId}, or switch to workspace #${park.keyTenantId}.`;
  }
  if (park.reason === 'sign_in_required') {
    return `⚠️ Workspace #${park.tenantId} is PARKED: the session was refused and could not be refreshed${httpSuffix(park)}, so ${effect}. It will NOT recover by itself. REMEDY: sign in again.`;
  }
  const why = park.reason === 'unreachable' ? 'the server did not answer' : 'the server answered with something that is not a workspace token';
  return `⚠️ Workspace #${park.tenantId} is PARKED: re-scoping the token to it failed (${why}${httpSuffix(park)}), so ${effect}. The host retries automatically; the base connection itself is not what failed. REMEDY: switch to workspace #${park.keyTenantId} until it answers.`;
}

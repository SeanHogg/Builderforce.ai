import * as vscode from "vscode";
import * as bfApi from "../bfApi";
import { sessionName } from "../sessions/sessionName";
import { currentCapabilityInputs } from "../tools/capabilityContext";
import { networkDenied } from "../tools/capabilityStates";
import { lastSavedSession, type WorkspaceCanvasSession } from "./workspaceSession";

/**
 * THE SESSION THIS WINDOW IS IN: the one a board was last opened on. The sidebar's chat draws no board and holds no session of its
 * own, so what it does to "the open session" (`/assign`) asks here.
 */
let current: WorkspaceCanvasSession | undefined;
const listeners = new Set<() => void>();

/** Notes the session a panel shows, when that changes: a panel redrawn on the same one does not take over from another. One that is
 *  pointed at a session again begins a new note (`WorkspaceSurface.switchTo`). */
export function sessionNote(): (session: WorkspaceCanvasSession) => void {
  let noted = "";
  return (session) => {
    const key = `${session.id}:${session.durable}:${session.tenantId ?? ""}`;
    if (key === noted) return;
    noted = key;
    current = session;
    for (const listener of [...listeners]) listener();
  };
}

/** The session was deleted: the window is in none until a panel goes to another. */
export function forgetOpenSession(id: string): void {
  if (current?.id !== id) return;
  current = undefined;
  for (const listener of [...listeners]) listener();
}

/** Runs `listener` whenever the window goes to another session. */
export function onOpenSession(listener: () => void): vscode.Disposable {
  listeners.add(listener);
  return { dispose: () => { listeners.delete(listener); } };
}

/**
 * The open session, by its present name; where no board was opened yet, the one this folder comes back to. Null when there is none.
 * Rejects when the workspace cannot be asked. Makes no session.
 */
export async function openSessionNow(ctx: vscode.ExtensionContext): Promise<WorkspaceCanvasSession | null> {
  const here = current && (current.tenantId === undefined || current.tenantId === bfApi.workspaceTenantId()) ? current : undefined;
  if (here && !here.durable) return here;
  if (networkDenied(currentCapabilityInputs())) throw new Error(vscode.l10n.t("This session could not be opened."));
  if (!here) return await lastSavedSession(ctx) ?? null;
  // Entered by its address alone, a session has no name of its own here yet.
  const row = (await bfApi.listCreationSessions(ctx.secrets)).find(({ id }) => id === here.id);
  return row ? { ...here, title: sessionName(row.title) } : here;
}

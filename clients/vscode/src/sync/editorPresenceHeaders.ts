import * as os from "node:os";

/**
 * The editor's presence, carried on the chat-sync transport instead of a call of its own.
 *
 * The extension made two background calls every few minutes (a chat-sync pass and a
 * `POST /api/vscode/connect` heartbeat). They are ONE call now, on the 15-minute cadence:
 * every sync request names this editor in these two headers, and the server records the
 * connection from the pull (`api/src/application/vscode/editorPresence.ts`, which spells
 * the same header names). `POST /api/vscode/connect` remains for the editor whose sync is
 * switched off (`presenceNeedsOwnCall`), so presence is one request either way.
 */
export const EDITOR_MACHINE_HEADER = "x-bf-editor-machine";
export const EDITOR_VERSION_HEADER = "x-bf-editor-version";

/** The cadence of the one background call: the sync heartbeat, and the standalone presence beat. */
export const BACKGROUND_BEAT_MS = 15 * 60_000;

/** The installed extension's version (what `connect` has always reported). */
export function extensionVersionOf(context: { extension: { packageJSON: unknown } }): string {
  return (context.extension.packageJSON as { version?: string }).version ?? "0.0.0";
}

export function editorPresenceHeaders(extensionVersion: string, machineName: string = os.hostname()): Record<string, string> {
  return { [EDITOR_MACHINE_HEADER]: machineName, [EDITOR_VERSION_HEADER]: extensionVersion };
}

/** Presence needs its own call only while chat sync is not granted (the sync pass carries it otherwise). */
export function presenceNeedsOwnCall(synchronizeAllowed: boolean | undefined): boolean {
  return synchronizeAllowed !== true;
}

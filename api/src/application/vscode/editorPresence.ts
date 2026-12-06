/**
 * VS Code editor presence as it arrives on a request.
 *
 * The editor used to make two background calls every few minutes: a chat-sync pull and a
 * presence heartbeat (`POST /api/vscode/connect`). They are one call now: the sync
 * transport names the editor in two headers, and `POST /api/sync/v1/pull` records the
 * connection from them. `/connect` stays for an editor with sync switched off, and for
 * older editors; both normalise through {@link normalizeEditorPresence}, so a connection
 * row is the same whichever call carried it.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { upsertVscodeConnection } from './vscodeConnections';

export const EDITOR_MACHINE_HEADER = 'x-bf-editor-machine';
export const EDITOR_VERSION_HEADER = 'x-bf-editor-version';

export interface EditorPresence {
  machineName: string;
  extensionVersion: string | null;
}

/** The stored shape of a connection's identity: bounded, with the same defaults everywhere. */
export function normalizeEditorPresence(machineName: string | null | undefined, extensionVersion: string | null | undefined): EditorPresence {
  return {
    machineName: (machineName ?? '').slice(0, 255) || 'vscode',
    extensionVersion: (extensionVersion ?? '').slice(0, 32) || null,
  };
}

/** The editor a request names, or null when it names none (a browser, an API client). */
export function readEditorPresence(headers: { get(name: string): string | null }): EditorPresence | null {
  const machine = headers.get(EDITOR_MACHINE_HEADER);
  if (!machine) return null;
  return normalizeEditorPresence(machine, headers.get(EDITOR_VERSION_HEADER));
}

/** Record the editor a sync request names, if any. Returns whether a row was written. */
export async function recordEditorPresenceFromRequest(
  db: Db,
  env: CacheEnv,
  headers: { get(name: string): string | null },
  who: { tenantId: number; userId: string },
): Promise<boolean> {
  const editor = readEditorPresence(headers);
  if (!editor) return false;
  try {
    return await upsertVscodeConnection(db, env, { ...who, ...editor });
  } catch (error) {
    // Presence is a rider on the sync pull: failing to record it must never fail the pull.
    reportCaughtError(error, { source: 'application/vscode/editorPresence.ts', operation: 'recordEditorPresenceFromRequest', level: 'warning' });
    return false;
  }
}

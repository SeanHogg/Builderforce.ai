import * as vscode from "vscode";
import { ROOM_DESIGN_FILE_MAX_BYTES, canvasRoomDesignFrom, isRoomDesignDocument, type CanvasRoomDesign } from "@builderforce/creation-canvas-contract";

/** Reading a room design from a file, whichever it is, and the bytes of one that is written. */

export function workspaceFolder(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

export const inFolder = (folder: vscode.Uri, file: string): vscode.Uri => vscode.Uri.joinPath(folder, ...file.split("/"));

/** The file's name for a message: its last path segment. */
export function nameOf({ path }: { path: string }): string {
  return path.split("/").pop() || path;
}

export const jsonBytes = (value: unknown): Uint8Array => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);

export const notARoom = (uri: vscode.Uri, cause?: unknown) => new Error(vscode.l10n.t("{0} is not a room design.", nameOf(uri)), { cause });

/** A JSON file's value. Its size is checked BEFORE it is read, so a huge file never lands in the extension host's memory. */
export async function readJson(uri: vscode.Uri, maxBytes: number): Promise<unknown> {
  const { size } = await vscode.workspace.fs.stat(uri);
  if (size > maxBytes) throw new Error(vscode.l10n.t("{0} is too big to be a room design.", nameOf(uri)));
  const bytes = await vscode.workspace.fs.readFile(uri);
  // Cut short, or with a merge's conflict markers in it.
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch (error) { throw notARoom(uri, error); }
}

/**
 * A `.room.json` read from disk (the workspace's own — perhaps a cloned repo's — or one the person picked), as the contract reads
 * it; a file that is not a room design is refused. Only the normalised design (`canvasRoomDesignFrom`) ever reaches the webview,
 * never the raw object.
 */
export async function readRoomFile(uri: vscode.Uri): Promise<CanvasRoomDesign> {
  const parsed = await readJson(uri, ROOM_DESIGN_FILE_MAX_BYTES);
  if (!isRoomDesignDocument(parsed)) throw notARoom(uri);
  return canvasRoomDesignFrom(parsed);
}

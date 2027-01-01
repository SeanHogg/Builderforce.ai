import { createHash } from "node:crypto";
import * as vscode from "vscode";
import { ROOM_DESIGN_FILE_MAX_BYTES, canvasRoomDesignFrom, isRoomDesignDocument, type CanvasRoomDesign } from "@builderforce/creation-canvas-contract";
import { replaceFile } from "../shared/replaceFile";

/** Reading and writing the workspace's room files, whichever of them it is. What may be written over is `worldRoomStore.ts`. */

export interface RoomFile { design: CanvasRoomDesign; hash: string }

export function workspaceFolder(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

export const inFolder = (folder: vscode.Uri, file: string): vscode.Uri => vscode.Uri.joinPath(folder, ...file.split("/"));

/** The file's name for a message: its last path segment. */
export function nameOf({ path }: { path: string }): string {
  return path.split("/").pop() || path;
}

export const jsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
export const jsonBytes = (value: unknown): Uint8Array => new TextEncoder().encode(jsonText(value));
/** A file's content hash, from its bytes or the (UTF-8) text written to it. */
export const hashOf = (content: Uint8Array | string): string => createHash("sha256").update(content).digest("hex");

export const notARoom = (uri: vscode.Uri, cause?: unknown) => new Error(vscode.l10n.t("{0} is not a room design.", nameOf(uri)), { cause });

/** A JSON file's value and bytes. Its size is checked BEFORE it is read, so a huge file never lands in the extension host's memory. */
export async function readJson(uri: vscode.Uri, maxBytes: number): Promise<{ parsed: unknown; bytes: Uint8Array }> {
  const { size } = await vscode.workspace.fs.stat(uri);
  if (size > maxBytes) throw new Error(vscode.l10n.t("{0} is too big to be a room design.", nameOf(uri)));
  const bytes = await vscode.workspace.fs.readFile(uri);
  // Cut short, or with a merge's conflict markers in it.
  try { return { parsed: JSON.parse(new TextDecoder().decode(bytes)), bytes }; } catch (error) { throw notARoom(uri, error); }
}

/**
 * A `.room.json` read from disk (the workspace's own — perhaps a cloned repo's — or one the person picked), as the contract reads
 * it; a file that is not a room design is refused. Only the normalised design (`canvasRoomDesignFrom`) ever reaches the webview,
 * never the raw object.
 */
export async function readRoomFile(uri: vscode.Uri): Promise<RoomFile> {
  const { parsed, bytes } = await readJson(uri, ROOM_DESIGN_FILE_MAX_BYTES);
  if (!isRoomDesignDocument(parsed)) throw notARoom(uri);
  return { design: canvasRoomDesignFrom(parsed), hash: hashOf(bytes) };
}

/** Write one of the workspace's room files whole. */
export const writeJson = (folder: vscode.Uri, file: string, text: string, beforeReplace?: () => Promise<void>): Promise<void> =>
  replaceFile(vscode.Uri.joinPath(folder, ...file.split("/").slice(0, -1)), nameOf({ path: file }), text, beforeReplace);

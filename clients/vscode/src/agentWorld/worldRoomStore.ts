import { createHash } from "node:crypto";
import * as vscode from "vscode";
import {
  ROOM_DESIGN_FILE_MAX_BYTES, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, canvasRoomDesignFrom, isNewerRoomDesign, isRoomDesignDocument, isRoomDesignReadOnly, type CanvasRoomDesign,
} from "@builderforce/creation-canvas-contract";
import { logLine } from "../diagnostics/errorReporter";
import { WORLD_ROOM_BEFORE_FILE, WORLD_ROOM_FILE, WORLD_ROOM_STRUCTURE_FILE, type AgentWorldRoomReply } from "../panels/agentWorldFrames";
import { isFileNotFound } from "../shared/fileSystemErrors";
import { messageOf } from "../shared/messageOf";
import { replaceFile } from "../shared/replaceFile";

/**
 * THE WORLD ROOM ON DISK. The room is in `hq.room.v3.json` when that file is there, else in `hq.room.json`. Other windows, a git
 * pull and older extensions write these files too, so a save goes over only what this session last read or wrote itself: anything
 * else on disk is kept, and the caller is told to read it ({@link StoredRoomKept}). Reads and saves run one at a time.
 */

/** A save refused because of what is on disk: the stored room stays, and the World has to read it. */
export class StoredRoomKept extends Error {}

interface RoomFile { design: CanvasRoomDesign; hash: string }
interface StoredRoom extends RoomFile { file: string; uri: vscode.Uri }

export function workspaceFolder(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

const inFolder = (folder: vscode.Uri, file: string): vscode.Uri => vscode.Uri.joinPath(folder, ...file.split("/"));

/** The workspace's `.builderforce/hq.room.json`, or undefined with no folder open. */
export function worldRoomUri(file: string = WORLD_ROOM_FILE): vscode.Uri | undefined {
  const folder = workspaceFolder();
  return folder && inFolder(folder, file);
}

/** The file's name for a message: its last path segment. */
export function nameOf({ path }: { path: string }): string {
  return path.split("/").pop() || path;
}

const jsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
export const jsonBytes = (value: unknown): Uint8Array => new TextEncoder().encode(jsonText(value));
/** A file's content hash, from its bytes or the (UTF-8) text written to it. */
const hashOf = (content: Uint8Array | string): string => createHash("sha256").update(content).digest("hex");

/**
 * A `.room.json` read from disk (the workspace's own — perhaps a cloned repo's — or one the person picked), as the contract reads
 * it. Its size is checked BEFORE it is read, so a huge file never lands in the extension host's memory; a file that is not a room
 * design is refused. Only the normalised design (`canvasRoomDesignFrom`) ever reaches the webview, never the raw object.
 */
export async function readRoomFile(uri: vscode.Uri): Promise<RoomFile> {
  const { size } = await vscode.workspace.fs.stat(uri);
  if (size > ROOM_DESIGN_FILE_MAX_BYTES) throw new Error(vscode.l10n.t("{0} is too big to be a room design.", nameOf(uri)));
  const bytes = await vscode.workspace.fs.readFile(uri);
  const notARoom = (cause?: unknown) => new Error(vscode.l10n.t("{0} is not a room design.", nameOf(uri)), { cause });
  let parsed: unknown;
  // Cut short, or with a merge's conflict markers in it.
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); } catch (error) { throw notARoom(error); }
  if (!isRoomDesignDocument(parsed)) throw notARoom();
  return { design: canvasRoomDesignFrom(parsed), hash: hashOf(bytes) };
}

/** One of the room's two files; undefined when it is not there. One that is there but unreadable is an error, not "none". */
async function readOne(folder: vscode.Uri, file: string): Promise<StoredRoom | undefined> {
  const uri = inFolder(folder, file);
  try {
    return { file, uri, ...(await readRoomFile(uri)) };
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    const why = vscode.l10n.t("{0} could not be read: {1}", file, messageOf(error));
    throw new StoredRoomKept(`${why} ${vscode.l10n.t("Nothing is saved over this file. Repair or remove it, then open the World again.")}`, { cause: error });
  }
}

/** The room on disk now; undefined when there is none yet. */
const readStored = async (folder: vscode.Uri): Promise<StoredRoom | undefined> =>
  (await readOne(folder, WORLD_ROOM_STRUCTURE_FILE)) ?? readOne(folder, WORLD_ROOM_FILE);

/** The content hash of each of the two files as this session last read or wrote it: the one content a save may replace. */
const known = new Map<string, string>();
/** The replaced room that is not in its file yet (null: the kept one is still to be forgotten). Each save tries it again first. */
let owed: { before: unknown } | undefined;

let turn: Promise<unknown> = Promise.resolve();
/** One read or save at a time: a save may touch both files, and two at once could leave the older room in force. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const done = turn.then(work);
  turn = done.catch(() => undefined); // The caller reports it; the next one still runs.
  return done;
}

/** The room a file replaced, while it is kept. One that cannot be read never holds up the room itself. */
async function readBefore(folder: vscode.Uri): Promise<Pick<AgentWorldRoomReply, "before">> {
  try {
    return { before: (await readRoomFile(inFolder(folder, WORLD_ROOM_BEFORE_FILE))).design };
  } catch (error) {
    if (!isFileNotFound(error)) logLine(`[agent world] ${WORLD_ROOM_BEFORE_FILE} could not be read: ${messageOf(error)}`);
    return {};
  }
}

/** Remember the plain file beside a schema 3 room, for the save that takes the room back to it. Unreadable, it never holds up the room; that save is then refused. */
async function knowPlainFile(folder: vscode.Uri): Promise<void> {
  try {
    const plain = await readOne(folder, WORLD_ROOM_FILE);
    if (plain) known.set(plain.file, plain.hash);
  } catch (error) {
    logLine(`[agent world] ${messageOf(error)}`);
  }
}

/** The stored design (null: none yet) and the kept one before it. From here on this session saves over what it read. */
export function readRoom(): Promise<AgentWorldRoomReply> {
  return inTurn(async () => {
    known.clear();
    owed = undefined;
    const folder = workspaceFolder();
    if (!folder) return { design: null };
    const stored = await readStored(folder);
    if (stored) known.set(stored.file, stored.hash);
    if (stored?.file === WORLD_ROOM_STRUCTURE_FILE) await knowPlainFile(folder);
    return { design: stored?.design ?? null, ...(await readBefore(folder)) };
  });
}

/** Write one of the room's files; its content's hash. `beforeReplace` rejects when the file must stay as it is. */
async function writeDesign(folder: vscode.Uri, file: string, design: CanvasRoomDesign, beforeReplace?: () => Promise<void>): Promise<string> {
  const text = jsonText(design);
  await replaceFile(vscode.Uri.joinPath(folder, ...file.split("/").slice(0, -1)), nameOf({ path: file }), text, beforeReplace);
  return hashOf(text);
}

/** Keep the room about to be replaced (null: forget the one that is kept). `check` runs right before the kept one changes; when it rejects, that one stays. */
async function keepBefore(folder: vscode.Uri, before: unknown, check: () => Promise<void>): Promise<void> {
  if (isRoomDesignDocument(before)) { await writeDesign(folder, WORLD_ROOM_BEFORE_FILE, canvasRoomDesignFrom(before), check); return; }
  await check();
  if (before !== null) return;
  try { await vscode.workspace.fs.delete(inFolder(folder, WORLD_ROOM_BEFORE_FILE)); } catch (error) { if (!isFileNotFound(error)) throw error; }
}

/** Rejects {@link StoredRoomKept} unless this file's content is the one this session knows. */
function requireKnown(room: StoredRoom): void {
  // A newer client's room holds fields this one never read: writing it back would lose them.
  if (isRoomDesignReadOnly(room.design)) throw new StoredRoomKept(newerVersion());
  if (known.get(room.file) !== room.hash) throw changedElsewhere();
}
const changedElsewhere = (): StoredRoomKept =>
  new StoredRoomKept(vscode.l10n.t("The stored room was changed somewhere else, so your last change was not saved over it. The World shows the stored room."));

/** Rejects {@link StoredRoomKept} unless a save to `file` replaces only what this session knows: the room in force, and `file` itself. */
async function requireReplaceable(folder: vscode.Uri, file: string): Promise<void> {
  const stored = await readStored(folder);
  if (!stored) { known.clear(); return; }
  requireKnown(stored);
  // The schema 3 room this session shows was removed somewhere else.
  if (stored.file === WORLD_ROOM_FILE && known.has(WORLD_ROOM_STRUCTURE_FILE)) throw changedElsewhere();
  // Going back below schema 3 writes over the plain file, which an older extension may have changed since.
  const plain = stored.file !== file && file === WORLD_ROOM_FILE ? await readOne(folder, file) : undefined;
  if (plain) requireKnown(plain);
}

/** Back below schema 3: the schema 3 file goes, when it is still the one this session knows. */
async function removeStructureFile(folder: vscode.Uri): Promise<void> {
  const stored = await readOne(folder, WORLD_ROOM_STRUCTURE_FILE);
  if (stored) { requireKnown(stored); await vscode.workspace.fs.delete(stored.uri); }
  known.delete(WORLD_ROOM_STRUCTURE_FILE);
}
const newerVersion = (): string => vscode.l10n.t("This room was saved by a newer version, so it can only be viewed here. Update to change it.");

/** Save the design, and `before`: the room it replaces (null: forget the kept one; undefined: leave it). */
export function saveRoom(design: unknown, before: unknown): Promise<void> {
  return inTurn(async () => {
    const folder = workspaceFolder();
    if (!folder || !isRoomDesignDocument(design)) return;
    if (isNewerRoomDesign(design.schemaVersion)) throw new Error(newerVersion());
    // What lands on disk is the design as the contract reads it: no stray keys, no out-of-range floor, whatever the webview sent.
    const next = canvasRoomDesignFrom(design);
    const file = next.schemaVersion >= ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION ? WORLD_ROOM_STRUCTURE_FILE : WORLD_ROOM_FILE;
    const check = () => requireReplaceable(folder, file);
    await check();
    if (before !== undefined) owed = { before };
    known.set(file, await writeDesign(folder, file, next, async () => {
      // The new room is beside its file now. Checked again: another window may have saved meanwhile, and then its kept room stays too.
      if (!owed) return check();
      // First the way back: if it cannot be stored, nothing is written over.
      await keepBefore(folder, owed.before, check);
      owed = undefined;
    }));
    // The schema 3 file goes last, so until the new design is on disk the room is still the old one.
    if (file === WORLD_ROOM_FILE) await removeStructureFile(folder);
  });
}

import * as vscode from "vscode";
import {
  ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, canvasRoomDesignFrom, defaultCanvasRoomDesign, isNewerRoomDesign, isRoomDesignDocument, isRoomDesignReadOnly, type CanvasRoomDesign,
} from "@builderforce/creation-canvas-contract";
import { logLine } from "../diagnostics/errorReporter";
import { WORLD_ROOM_BEFORE_FILE, WORLD_ROOM_FILE, WORLD_ROOM_STRUCTURE_FILE, type AgentWorldRoomReply } from "../panels/agentWorldFrames";
import { isFileNotFound } from "../shared/fileSystemErrors";
import { messageOf } from "../shared/messageOf";
import { hashOf, inFolder, jsonText, readRoomFile, workspaceFolder, writeJson, type RoomFile } from "./worldRoomFiles";
import { createUnsavedRoomEdits, type UnsavedEdit, type UnsavedRoomEdits } from "./worldRoomUnsaved";

/**
 * THE WORLD ROOM ON DISK. The room is in `hq.room.v3.json` when that file is there, else in `hq.room.json`. Other windows, a git
 * pull and older extensions write these files too, so a save goes over only what this session last read or wrote itself: anything
 * else on disk is kept, and the caller is told to read it ({@link StoredRoomKept}). Reads and saves run one at a time.
 *
 * The person's edit that was not saved is kept too (`worldRoomUnsaved.ts`), with the room it was made on: the last one that was
 * really read or saved. It outlives the World and the window.
 */

/** A save refused because of what is on disk: the stored room stays, and the World has to read it. */
export class StoredRoomKept extends Error {}

interface StoredRoom extends RoomFile { file: string; uri: vscode.Uri }

/** The workspace's `.builderforce/hq.room.json`, or undefined with no folder open. */
export function worldRoomUri(file: string = WORLD_ROOM_FILE): vscode.Uri | undefined {
  const folder = workspaceFolder();
  return folder && inFolder(folder, file);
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
/** The room as it was last really read or saved, which a failed save does not move: what an unsaved edit is compared with. */
let base = defaultCanvasRoomDesign();
/** The folder the room was read from (none open: no folder), which everything this World sends is about. Undefined before the first read. */
let home: { folder: vscode.Uri | undefined } | undefined;

const keyOf = ({ scheme, authority, path }: vscode.Uri): string => JSON.stringify([scheme, authority, path]);
const isOpen = (folder: vscode.Uri): boolean => {
  const now = workspaceFolder();
  return now !== undefined && keyOf(now) === keyOf(folder);
};
const editsByFolder = new Map<string, UnsavedRoomEdits>();
/** The kept edits of one folder: they never move to another. */
function unsavedEdits(folder: vscode.Uri): UnsavedRoomEdits {
  const edits = editsByFolder.get(keyOf(folder)) ?? createUnsavedRoomEdits();
  editsByFolder.set(keyOf(folder), edits);
  return edits;
}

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

/**
 * The stored design (null: none yet), the kept one before it, and the edit that is not saved. From here on this session saves over
 * what it read. `made`: the World's room now, whose last save was refused.
 */
export function readRoom(made?: unknown): Promise<AgentWorldRoomReply> {
  return inTurn(async () => {
    known.clear();
    owed = undefined;
    const folder = workspaceFolder();
    // It was made on the room that was read before, in whatever folder that was.
    const madeIn = home ? home.folder : folder;
    if (madeIn && isRoomDesignDocument(made)) await unsavedEdits(madeIn).failed(madeIn, { on: base, made: canvasRoomDesignFrom(made) }, false);
    // A World that shows another folder's office starts from an empty one here: what is on its screen is not this folder's.
    const none = made !== undefined && madeIn && !isOpen(madeIn) ? defaultCanvasRoomDesign() : null;
    home = { folder };
    base = defaultCanvasRoomDesign();
    if (!folder) return { design: none };
    const unsaved = await unsavedEdits(folder).offer(folder);
    const stored = await readStored(folder);
    base = stored?.design ?? defaultCanvasRoomDesign();
    if (stored) known.set(stored.file, stored.hash);
    if (stored?.file === WORLD_ROOM_STRUCTURE_FILE) await knowPlainFile(folder);
    return { design: stored?.design ?? none, ...(await readBefore(folder)), ...(unsaved && { unsaved }) };
  });
}

/** The person discarded the edit they were offered; the next one that is kept. */
export function discardUnsaved(): Promise<UnsavedEdit | undefined> {
  return inTurn(async () => {
    const folder = home?.folder;
    return folder && unsavedEdits(folder).decided(folder);
  });
}

/** Write one of the room's files; its content's hash. `beforeReplace` rejects when the file must stay as it is. */
async function writeDesign(folder: vscode.Uri, file: string, design: CanvasRoomDesign, beforeReplace?: () => Promise<void>): Promise<string> {
  const text = jsonText(design);
  await writeJson(folder, file, text, beforeReplace);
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

/** Put `next` in the place of the stored room, which has to be the one this session knows. */
async function replaceStored(folder: vscode.Uri, next: CanvasRoomDesign, before: unknown): Promise<void> {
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
}

/**
 * Save the design, and `before`: the room it replaces (null: forget the kept one; undefined: leave it). With `keep`, a design that
 * could not be saved is kept for the next read. `applied`: it holds the edit the person was offered, which goes only once this save is
 * through; the next one that is kept is returned then.
 */
export function saveRoom(design: unknown, before: unknown, { keep = false, applied = false } = {}): Promise<UnsavedEdit | undefined> {
  return inTurn(async () => {
    const folder = home ? home.folder : workspaceFolder();
    if (!folder || !isRoomDesignDocument(design)) return undefined;
    if (isNewerRoomDesign(design.schemaVersion)) throw new Error(newerVersion());
    // What lands on disk is the design as the contract reads it: no stray keys, no out-of-range floor, whatever the webview sent.
    const next = canvasRoomDesignFrom(design);
    try {
      if (!isOpen(folder)) throw new StoredRoomKept(vscode.l10n.t("The folder this office belongs to is not open any more, so your last change was not saved. You can apply it when you open that folder again."));
      await replaceStored(folder, next, before);
    } catch (error) {
      if (keep) await unsavedEdits(folder).failed(folder, { on: base, made: next }, applied);
      throw error;
    }
    base = next;
    return unsavedEdits(folder).saved(folder, applied);
  });
}

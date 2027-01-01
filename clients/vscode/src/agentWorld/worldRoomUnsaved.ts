import * as vscode from "vscode";
import { ROOM_DESIGN_FILE_MAX_BYTES, canvasRoomDesignFrom, isNewerRoomDesign, isRoomDesignDocument, reapplyRoomEdit, type CanvasRoomDesign } from "@builderforce/creation-canvas-contract";
import { logLine } from "../diagnostics/errorReporter";
import { WORLD_ROOM_UNSAVED_FILE, type UnsavedRoomEdit } from "../panels/agentWorldFrames";
import { isFileNotFound } from "../shared/fileSystemErrors";
import { ensureIgnoredCacheDir } from "../shared/ignoredCacheDir";
import { messageOf } from "../shared/messageOf";
import { hashOf, inFolder, jsonText, notARoom, readJson, writeJson } from "./worldRoomFiles";

/**
 * THE PERSON'S ROOM EDITS THAT WERE NOT SAVED, each in a file of its own until it is saved, applied or discarded. Other windows on
 * the same folder keep theirs beside them, so a file is replaced or removed only while it holds what this window last read from it
 * or wrote to it. Past {@link UNSAVED_EDITS_MAX} files none is pushed out: the new edit stays in memory, which is logged. So does one
 * whose file could not be written, and both are tried again.
 */
export const UNSAVED_EDITS_MAX = 5;
/** Two rooms. */
const MAX_BYTES = 2 * ROOM_DESIGN_FILE_MAX_BYTES;
const FILES: readonly string[] = Array.from({ length: UNSAVED_EDITS_MAX }, (_, i) => (i === 0 ? WORLD_ROOM_UNSAVED_FILE : WORLD_ROOM_UNSAVED_FILE.replace(/json$/, `${i + 1}.json`)));

export type UnsavedEdit = UnsavedRoomEdit<CanvasRoomDesign>;
/** A file, and the hash of the content this window knows it by. */
interface Place { file: string; hash: string }
interface Kept {
  edit: UnsavedEdit;
  place?: Place;
  /** Its file holds `edit`. */
  stored: boolean;
  /** The files whose edits are part of this one: they go once this one is stored, or decided. */
  replaces: Place[];
}

class FileTaken extends Error {}
const log = (what: string, error: unknown): void => logLine(`[agent world] ${what}: ${messageOf(error)}`);
const placesOf = ({ place, replaces }: Kept): Place[] => [...(place ? [place] : []), ...replaces];
const samePlace = (a: Place | undefined, b: Place | undefined): boolean => a?.file === b?.file && a?.hash === b?.hash;

/** The hash of what is in the file now; undefined when it is not there. */
async function hashAt(folder: vscode.Uri, file: string): Promise<string | undefined> {
  const uri = inFolder(folder, file);
  try {
    // No window writes one this big.
    if ((await vscode.workspace.fs.stat(uri)).size > MAX_BYTES) return "";
    return hashOf(await vscode.workspace.fs.readFile(uri));
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
}

/** Write the edit to its own file, or to the first one that is free. */
async function write(folder: vscode.Uri, { edit, place }: Kept): Promise<Place> {
  const text = jsonText(edit);
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error("the edit is too big to keep");
  if (folder.scheme === "file") await ensureIgnoredCacheDir(folder.fsPath);
  for (const file of place ? [place.file, ...FILES.filter((other) => other !== place.file)] : FILES) {
    const requireFree = async (): Promise<void> => {
      const hash = await hashAt(folder, file);
      if (hash !== undefined && !samePlace({ file, hash }, place)) throw new FileTaken();
    };
    try {
      await requireFree();
      await writeJson(folder, file, text, requireFree);
      return { file, hash: hashOf(text) };
    } catch (error) {
      if (!(error instanceof FileTaken)) throw error;
    }
  }
  throw new Error(`${UNSAVED_EDITS_MAX} edits are kept already, so this one is kept only until the editor closes`);
}

/** The edit in a file; undefined when there is none to offer. One that cannot be read, or that a newer version wrote, stays as it is. */
async function readKept(folder: vscode.Uri, file: string): Promise<Kept | undefined> {
  const uri = inFolder(folder, file);
  try {
    const { parsed, bytes } = await readJson(uri, MAX_BYTES);
    const { on, made } = (parsed ?? {}) as Partial<UnsavedRoomEdit>;
    if (!isRoomDesignDocument(on) || !isRoomDesignDocument(made)) throw notARoom(uri);
    // It holds fields this version never read: applied here, they would be lost.
    if (isNewerRoomDesign(on.schemaVersion) || isNewerRoomDesign(made.schemaVersion)) throw new Error("a newer version wrote it");
    return { edit: { on: canvasRoomDesignFrom(on), made: canvasRoomDesignFrom(made) }, place: { file, hash: hashOf(bytes) }, stored: true, replaces: [] };
  } catch (error) {
    if (!isFileNotFound(error)) log(`${file} is not offered`, error);
    return undefined;
  }
}

export interface UnsavedRoomEdits {
  /** The World's room could not be saved. `applied`: it holds the offered edit, which is then no longer offered by itself. */
  failed(folder: vscode.Uri, edit: UnsavedEdit, applied: boolean): Promise<void>;
  /** The World's room was saved, with all that failed before it, and the offered edit when it was `applied`: then the next one to offer. */
  saved(folder: vscode.Uri, applied: boolean): Promise<UnsavedEdit | undefined>;
  /** The person decided on the offered edit: the next one to offer. */
  decided(folder: vscode.Uri): Promise<UnsavedEdit | undefined>;
  /** The edit the World offers now: what it could not save itself, together with the one it offered, else the next one that is kept. */
  offer(folder: vscode.Uri): Promise<UnsavedEdit | undefined>;
}

/** One window's view of the kept edits. Its calls run one at a time (`worldRoomStore.ts`). */
export function createUnsavedRoomEdits(): UnsavedRoomEdits {
  let offered: Kept | undefined;
  /** The World's room since the last read, while its last save did not go through. */
  let failed: Kept | undefined;
  /** Files of decided edits that could not be removed: never offered again. */
  let leftOver: Place[] = [];

  async function remove(folder: vscode.Uri, places: readonly Place[]): Promise<void> {
    for (const place of places) {
      try {
        if ((await hashAt(folder, place.file)) === place.hash) await vscode.workspace.fs.delete(inFolder(folder, place.file));
      } catch (error) {
        if (isFileNotFound(error)) continue;
        log(`${place.file} could not be removed`, error);
        leftOver.push(place);
      }
    }
  }

  async function store(folder: vscode.Uri, kept: Kept): Promise<void> {
    try {
      const place = await write(folder, kept);
      Object.assign(kept, { place, stored: true });
      leftOver = leftOver.filter(({ file }) => file !== place.file);
      await remove(folder, kept.replaces.splice(0));
    } catch (error) {
      log("an edit that was not saved could not be kept on disk", error);
    }
  }

  async function decided(folder: vscode.Uri): Promise<UnsavedEdit | undefined> {
    const places = offered ? placesOf(offered) : [];
    offered = undefined;
    await remove(folder, places);
    offered = await next(folder);
    return offered?.edit;
  }

  /** The offered one while its file is there, else the first. Not the World's own failed one: that is still on its screen. */
  async function next(folder: vscode.Uri): Promise<Kept | undefined> {
    await remove(folder, leftOver.splice(0));
    let first: Kept | undefined;
    for (const file of FILES) {
      const kept = await readKept(folder, file);
      if (!kept || [...leftOver, failed?.place].some((place) => samePlace(place, kept.place))) continue;
      if (samePlace(kept.place, offered?.place)) return kept;
      first ??= kept;
    }
    return first;
  }

  return {
    async failed(folder, edit, applied) {
      failed = { edit, place: failed?.place, stored: false, replaces: [...(failed?.replaces ?? []), ...(applied && offered ? placesOf(offered) : [])] };
      if (applied) offered = undefined;
      await store(folder, failed);
    },
    async saved(folder, applied) {
      const places = failed ? placesOf(failed) : [];
      failed = undefined;
      await remove(folder, places);
      if (applied) return decided(folder);
      if (offered && !offered.stored) await store(folder, offered);
      return undefined;
    },
    decided,
    async offer(folder) {
      if (failed) {
        const { edit, place, replaces } = failed;
        offered = offered
          ? { edit: { on: edit.on, made: reapplyRoomEdit(offered.edit.on, offered.edit.made, edit.made) }, place, stored: false, replaces: [...replaces, ...placesOf(offered)] }
          : failed;
        failed = undefined;
      }
      if (offered && !offered.stored) await store(folder, offered);
      // One that is only in memory is offered until the person decides on it.
      if (!offered || offered.stored) offered = await next(folder);
      return offered?.edit;
    },
  };
}

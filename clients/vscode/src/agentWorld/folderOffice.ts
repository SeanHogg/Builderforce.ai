import * as vscode from "vscode";
import {
  ROOM_DESIGN_FILE_MAX_BYTES, canvasRoomDesignFrom, isNewerRoomDesign, isRoomDesignDocument, isRoomDesignReadOnly, reapplyRoomEdit,
  type CanvasRoomDesign,
} from "@builderforce/creation-canvas-contract";
import { logLine } from "../diagnostics/errorReporter";
import type { AgentWorldFolderOffice } from "../panels/agentWorldFrames";
import { isFileNotFound } from "../shared/fileSystemErrors";
import { messageOf } from "../shared/messageOf";
import { inFolder, notARoom, readJson, readRoomFile, workspaceFolder } from "./worldRoomFiles";

/**
 * THE OFFICE AN EARLIER VERSION KEPT IN THE OPENED FOLDER. The World's office is the session's room object now; this reads the old
 * files so that the person can add one to a session (the web canvas's `useFolderOffice`). Nothing here writes, moves or deletes one of
 * them: older versions may still use them, and the person can always open the file by hand.
 */

/** A building's file first: where it is there, it was the office. */
const OFFICE_FILES = [".builderforce/hq.room.v3.json", ".builderforce/hq.room.json"] as const;
/** The office that was there before it was replaced. */
const BEFORE_FILE = ".builderforce/hq.room.before.json";
/** The edits that could not be saved into it: each holds the office it was made on, and what it made of it. */
const UNSAVED_FILES = ["", ".2", ".3", ".4", ".5"].map((nth) => `.builderforce/cache/hq.room.unsaved${nth}.json`);
const UNSAVED_MAX_BYTES = 2 * ROOM_DESIGN_FILE_MAX_BYTES;

/** `read`'s answer where the file is not there; any other failure is thrown on. */
async function ifThere<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    if (isFileNotFound(error)) return undefined;
    throw error;
  }
}

/** The folder's office file, if it has one. */
export async function folderOfficeFile(): Promise<{ file: string; uri: vscode.Uri } | undefined> {
  const folder = workspaceFolder();
  if (!folder) return undefined;
  for (const file of OFFICE_FILES) {
    const uri = inFolder(folder, file);
    if (await ifThere(async () => vscode.workspace.fs.stat(uri))) return { file, uri };
  }
  return undefined;
}

/** One edit that was never saved, put on the office. Without an office it is the whole of what it made. */
async function withUnsaved(uri: vscode.Uri, office: CanvasRoomDesign | undefined): Promise<CanvasRoomDesign> {
  const { on, made } = (await readJson(uri, UNSAVED_MAX_BYTES) ?? {}) as { on?: unknown; made?: unknown };
  if (!isRoomDesignDocument(on) || !isRoomDesignDocument(made)) throw notARoom(uri);
  if (isNewerRoomDesign(on.schemaVersion) || isNewerRoomDesign(made.schemaVersion)) throw new Error(vscode.l10n.t("A newer version saved it. Update to use it."));
  const edited = canvasRoomDesignFrom(made);
  return office ? reapplyRoomEdit(canvasRoomDesignFrom(on), edited, office) : edited;
}

async function readFolderOffice(folder: vscode.Uri): Promise<Pick<AgentWorldFolderOffice, "choices" | "unread">> {
  const choices: AgentWorldFolderOffice["choices"][number][] = [];
  const unread: AgentWorldFolderOffice["unread"][number][] = [];
  /** Undefined where the file is not there, or cannot be read: that is then said with its reason. */
  const readOr = async <T>(file: string, read: (uri: vscode.Uri) => Promise<T>): Promise<T | undefined> => {
    try {
      return await ifThere(() => read(inFolder(folder, file)));
    } catch (error) {
      logLine(`[agent world] ${file} could not be read: ${messageOf(error)}`);
      unread.push({ file, reason: messageOf(error) });
      return undefined;
    }
  };

  const found = await folderOfficeFile();
  const office = found && await readOr(found.file, readRoomFile);
  if (office) choices.push({ kind: "office", design: office });
  // What a newer version wrote is not put together with anything here.
  if (!office || !isRoomDesignReadOnly(office)) {
    let edited = office;
    for (const file of UNSAVED_FILES) edited = await readOr(file, (uri) => withUnsaved(uri, edited)) ?? edited;
    if (edited && edited !== office) choices.push({ kind: "withEdits", design: edited });
  }
  const before = await readOr(BEFORE_FILE, readRoomFile);
  if (before) choices.push({ kind: "before", design: before });
  return { choices, unread };
}

/** One key for each folder, so two windows that decide at the same moment never overwrite what the other one noted. */
const settledKey = ({ scheme, authority, path }: vscode.Uri): string => `builderforce.folderOffice.settled:${JSON.stringify([scheme, authority, path])}`;

/** What the opened folder has of an office, and whether the person decided on it before; null when it has nothing. */
export async function folderOffice(state: vscode.Memento): Promise<AgentWorldFolderOffice | null> {
  const folder = workspaceFolder();
  if (!folder) return null;
  const { choices, unread } = await readFolderOffice(folder);
  return choices.length || unread.length ? { choices, unread, settled: state.get<boolean>(settledKey(folder), false) } : null;
}

export async function settleFolderOffice(state: vscode.Memento): Promise<void> {
  const folder = workspaceFolder();
  if (folder) await state.update(settledKey(folder), true);
}

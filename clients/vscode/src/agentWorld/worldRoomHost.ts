import * as vscode from "vscode";
import {
  AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_FOLDER, AGENT_WORLD_ROOM_FOLDER_SETTLED, AGENT_WORLD_ROOM_OPEN,
  type AgentWorldFolderReply, type AgentWorldRoomReply,
} from "../panels/agentWorldFrames";
import { canvasRoomDesignFrom, isRoomDesignDocument } from "@builderforce/creation-canvas-contract";
import { logLine } from "../diagnostics/errorReporter";
import { ASSET_MAX_MODEL_BYTES } from "@builderforce/asset-limits";
import { byteSizeText } from "../shared/byteSizeText";
import { messageOf } from "../shared/messageOf";
import { folderOffice, folderOfficeFile, settleFolderOffice } from "./folderOffice";
import { jsonBytes, nameOf, readRoomFile, workspaceFolder } from "./worldRoomFiles";

/**
 * THE WORLD ROOM'S HOST: what the editor adds to the session's office (`HostOffice`, `@builderforce/knowledge-graph-view`). The office
 * is the session's room object, which the session's board reads and saves as on the web; nothing here keeps one.
 *  - Download / Upload are VS Code's own save and open dialogs, so a `.room.json` moves between the editor and the web unchanged;
 *  - an exported 3D model (`.glb`) goes where the person picks, through the same save dialog;
 *  - the office an earlier version kept in the opened folder is read so that the person can add it to a session (`folderOffice.ts`).
 * Every field the webview sends is checked here; the webview never names a path.
 */

type Respond = (id: string | undefined, ok: boolean, data?: unknown, error?: string) => void;
type RoomMessage = { type: string; id?: string } & Record<string, unknown>;

const ROOM_FILTERS = (): Record<string, string[]> => ({ [vscode.l10n.t("Room design")]: ["json"] });

/** Where the person wants a file, offered as `name` in the workspace; undefined when they cancel. */
function askWhereToSave(name: string, filters: Record<string, string[]>, saveLabel: string): Thenable<vscode.Uri | undefined> {
  const base = workspaceFolder();
  return vscode.window.showSaveDialog({ ...(base && { defaultUri: vscode.Uri.joinPath(base, name) }), filters, saveLabel });
}

async function downloadRoom(design: unknown, fileName: unknown): Promise<void> {
  if (!isRoomDesignDocument(design)) return;
  const name = typeof fileName === "string" && /^[\w.-]+\.room\.json$/.test(fileName) ? fileName : "room.room.json";
  const target = await askWhereToSave(name, ROOM_FILTERS(), vscode.l10n.t("Download design"));
  if (target) await vscode.workspace.fs.writeFile(target, jsonBytes(canvasRoomDesignFrom(design)));
}

/** The first bytes of every GLB file ("glTF"). */
const GLB_MAGIC = 0x46546c67;

/** Why an exported model cannot be saved, in words; undefined when it can. Its size is told from the text, before it is decoded. */
function exportRefusal(base64: unknown): string | undefined {
  if (typeof base64 !== "string" || !base64) return vscode.l10n.t("The 3D model did not arrive, so nothing was saved. Export it again.");
  if (Buffer.byteLength(base64, "base64") > ASSET_MAX_MODEL_BYTES) {
    return vscode.l10n.t("The 3D model is larger than {0}, so it was not saved. Remove some uploaded models and export it again.", byteSizeText(ASSET_MAX_MODEL_BYTES));
  }
  // 16 base64 characters hold the 12-byte header.
  const head = Buffer.from(base64.slice(0, 16), "base64");
  return head.length === 12 && head.readUInt32LE(0) === GLB_MAGIC ? undefined
    : vscode.l10n.t("The exported file is not a 3D model, so nothing was saved. Export it again.");
}

async function exportRoomModel(base64: unknown, fileName: unknown): Promise<void> {
  const refusal = exportRefusal(base64);
  if (refusal !== undefined) {
    logLine(`[agent world] an exported 3D model was not saved: ${refusal}`);
    void vscode.window.showWarningMessage(refusal);
    return;
  }
  const name = typeof fileName === "string" && /^[\w.-]+\.glb$/.test(fileName) ? fileName : "office.glb";
  const target = await askWhereToSave(name, { [vscode.l10n.t("3D model")]: ["glb"] }, vscode.l10n.t("Save the file"));
  if (!target) {
    void vscode.window.showInformationMessage(vscode.l10n.t("The 3D model was not saved."));
    return;
  }
  try {
    await vscode.workspace.fs.writeFile(target, new Uint8Array(Buffer.from(base64 as string, "base64")));
  } catch (error) {
    logLine(`[agent world] the exported 3D model could not be written: ${messageOf(error)}`);
    void vscode.window.showWarningMessage(vscode.l10n.t("{0} could not be saved: {1}", nameOf(target), messageOf(error)));
  }
}

async function openRoom(): Promise<AgentWorldRoomReply> {
  // The office an earlier version kept in this folder is the first one offered: it can always be brought back by hand.
  const kept = await folderOfficeFile().catch((error: unknown) => {
    logLine(`[agent world] the folder's office was not looked up: ${messageOf(error)}`);
    return undefined;
  });
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false, filters: ROOM_FILTERS(), openLabel: vscode.l10n.t("Upload design"), ...(kept && { defaultUri: kept.uri }),
  });
  const uri = picked?.[0];
  return { design: uri ? await readRoomFile(uri) : null };
}

/** The World room's messages; true when `msg` was one of them. `state` remembers for which folders the person decided on the old office. */
export async function handleWorldRoomMessage(state: vscode.Memento, msg: RoomMessage, respond: Respond): Promise<boolean> {
  /** An answer, or the reason there is none, for the request that asked. */
  const answer = async (reply: () => Promise<unknown>): Promise<true> => {
    try {
      respond(msg.id, true, await reply());
    } catch (error) {
      logLine(`[agent world] ${msg.type} failed: ${messageOf(error)}`);
      respond(msg.id, false, undefined, messageOf(error));
    }
    return true;
  };
  switch (msg.type) {
    case AGENT_WORLD_ROOM_DOWNLOAD:
      await downloadRoom(msg.design, msg.fileName);
      return true;
    case AGENT_WORLD_ROOM_EXPORT:
      await exportRoomModel(msg.base64, msg.fileName);
      return true;
    case AGENT_WORLD_ROOM_OPEN:
      return answer(openRoom);
    case AGENT_WORLD_ROOM_FOLDER:
      return answer(async (): Promise<AgentWorldFolderReply> => ({ office: await folderOffice(state) }));
    case AGENT_WORLD_ROOM_FOLDER_SETTLED:
      return answer(async () => { await settleFolderOffice(state); return {}; });
    default:
      return false;
  }
}

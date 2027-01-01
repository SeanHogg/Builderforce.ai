import * as vscode from "vscode";
import {
  AGENT_WORLD_ROOM_BINDINGS, AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_DRAFT, AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_FORGET, AGENT_WORLD_ROOM_OPEN, AGENT_WORLD_ROOM_READ,
  AGENT_WORLD_ROOM_SELL, AGENT_WORLD_ROOM_UPLOAD, AGENT_WORLD_ROOM_WRITE, WORLD_ROOM_FILE,
  type AgentWorldRoomReply, type AgentWorldRoomSaveReply, type AgentWorldRoomUploadReply,
} from "../panels/agentWorldFrames";
import { canvasRoomDesignFrom, isRoomDesignDocument } from "@builderforce/creation-canvas-contract";
import { getApiKey, getWebBaseUrl } from "../gateway/gateway";
import { logLine } from "../diagnostics/errorReporter";
import { ASSET_MAX_MODEL_BYTES } from "@builderforce/asset-limits";
import { byteSizeText } from "../shared/byteSizeText";
import { messageOf } from "../shared/messageOf";
import { jsonBytes, nameOf, readRoomFile, workspaceFolder } from "./worldRoomFiles";
import { StoredRoomKept, discardUnsaved, readRoom, saveRoom } from "./worldRoomStore";

export { worldRoomUri } from "./worldRoomStore";

/**
 * THE WORLD ROOM'S HOST — the VS Code half of the ONE Room designer's ports (`@builderforce/knowledge-graph-view/room-designer`),
 * the web canvas's storage, download and publish panel done the editor's way:
 *  - the design is kept in the workspace at `.builderforce/hq.room.json` (read when the World opens, written after each edit);
 *    a room that needs schema 3 is kept beside it in `hq.room.v3.json`, which extensions that would lose its levels never open.
 *    The files themselves, and what may be written over, are `worldRoomStore.ts`;
 *  - Download / Upload are VS Code's own save and open dialogs, so a `.room.json` moves between the editor and the web unchanged;
 *  - an exported 3D model (`.glb`) goes where the person picks, through the same save dialog;
 *  - an uploaded model or picture is stored in the account with the extension's credential (`uploadToAccount`);
 *  - whom a piece can belong to is read from the account (`worldRoomLists.ts`);
 *  - Sell needs an account: signed out ⇒ the sign-in prompt; signed in ⇒ a board holding this room, opened on its publish panel.
 * Every field the webview sends is checked here; the webview never names a path.
 */

type Respond = (id: string | undefined, ok: boolean, data?: unknown, error?: string) => void;
type RoomMessage = { type: string; id?: string } & Record<string, unknown>;

const ROOM_FILTERS = (): Record<string, string[]> => ({ [vscode.l10n.t("Room design")]: ["json"] });

/** Save an edit. The person is told of one that did not go through; `reload`: the disk holds another room, which the World has to show. */
async function writeRoom({ design, before, keep, applied }: Record<string, unknown>): Promise<AgentWorldRoomSaveReply> {
  try {
    const unsaved = await saveRoom(design, before, { keep: keep === true, applied: applied === true });
    return { reload: false, ...(unsaved && { unsaved }) };
  } catch (error) {
    logLine(`[agent world] ${WORLD_ROOM_FILE} could not be written: ${messageOf(error)}`);
    void vscode.window.showWarningMessage(vscode.l10n.t("{0} could not be saved: {1}", WORLD_ROOM_FILE, messageOf(error)));
    return { reload: error instanceof StoredRoomKept };
  }
}

/** The World's edit that it has not sent a save for yet: a closed tab can send nothing any more. */
let draft: RoomMessage | undefined;
/** The last save, which the editor waits for when it closes. */
let lastSave: Promise<unknown> = Promise.resolve();
/** Save the edit that was still settling when its World closed. Resolves once the saves before it are through too. */
export async function saveRoomDraft(): Promise<void> {
  const last = draft;
  draft = undefined;
  if (last) lastSave = writeRoom({ design: last.design, before: last.before, keep: true });
  await lastSave;
}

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
  const picked = await vscode.window.showOpenDialog({ canSelectMany: false, filters: ROOM_FILTERS(), openLabel: vscode.l10n.t("Upload design") });
  const uri = picked?.[0];
  return { design: uri ? (await readRoomFile(uri)).design : null };
}

async function uploadPiece(secrets: vscode.SecretStorage, msg: RoomMessage): Promise<AgentWorldRoomUploadReply> {
  if (typeof msg.name !== "string" || typeof msg.mime !== "string" || typeof msg.base64 !== "string") return { url: null };
  try {
    const bytes = new Uint8Array(Buffer.from(msg.base64, "base64"));
    // The account upload (and the chat ingress it lives with) loads only when a piece is actually uploaded.
    const { uploadToAccount } = await import("../host/hostIngress");
    return { url: (await uploadToAccount(secrets, { name: msg.name, mime: msg.mime, bytes })).url };
  } catch (error) {
    // The person's own sentence (signed out, over the limit, offline): the rail then says the upload did not go through.
    void vscode.window.showWarningMessage(messageOf(error));
    return { url: null };
  }
}

/** The canvas board with its publish panel open on `objectId` (the `?publish=` deep link, `useCanvasFocusState.ts`). */
export function roomPublishUrl(webBase: string, sessionId: string, objectId: string): string {
  return `${webBase}/create/${encodeURIComponent(sessionId)}?publish=${encodeURIComponent(objectId)}`;
}

/**
 * Sell. A listing is a room CARD of a canvas board (`POST /api/creation-listings`, `{ sessionId, objectId }`), priced and named in
 * the canvas's publish panel. Signed out ⇒ the sign-in prompt (an account is what selling needs). Signed in ⇒ the create-session
 * route makes a board holding this room (`roomDesign`, read by the contract's reader server-side) and names its card, and the
 * browser opens that board with the publish panel on the card: the same panel, checks and pricing step the web's Sell uses.
 */
async function sellRoom(secrets: vscode.SecretStorage, design: unknown): Promise<void> {
  if (!isRoomDesignDocument(design)) return;
  if (!(await getApiKey(secrets))) {
    const signIn = vscode.l10n.t("Sign In");
    const pick = await vscode.window.showWarningMessage(vscode.l10n.t("Sign in to BuilderForce to sell this room."), signIn);
    if (pick === signIn) void vscode.commands.executeCommand("builderforce.signIn");
    return;
  }
  const { createRoomSaleSession } = await import("../bfApi/creationSessions");
  const sale = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t("Preparing this room for sale…") },
    () => createRoomSaleSession(secrets, design, vscode.l10n.t("HQ room")),
  );
  if (!sale.roomObjectId) throw new Error(vscode.l10n.t("BuilderForce did not create the room to sell. Try again."));
  if (!(await vscode.env.openExternal(vscode.Uri.parse(roomPublishUrl(getWebBaseUrl(), sale.sessionId, sale.roomObjectId))))) {
    throw new Error(vscode.l10n.t("The desktop app could not open the BuilderForce publish panel."));
  }
}

/** The World room's messages; true when `msg` was one of them. Errors reach the webview's request, or the panel's reporter. */
export async function handleWorldRoomMessage(secrets: vscode.SecretStorage, msg: RoomMessage, respond: Respond): Promise<boolean> {
  switch (msg.type) {
    case AGENT_WORLD_ROOM_READ:
      try {
        // The room that comes with it holds the draft. Without one, this is a World that starts again.
        if (msg.made === undefined) await saveRoomDraft();
        draft = undefined;
        respond(msg.id, true, await readRoom(msg.made));
      } catch (error) {
        // The stage shows a room that cannot be changed; the Room design tab, which says why, may not be open.
        logLine(`[agent world] the stored room could not be read: ${messageOf(error)}`);
        void vscode.window.showWarningMessage(messageOf(error));
        respond(msg.id, false, undefined, messageOf(error));
      }
      return true;
    case AGENT_WORLD_ROOM_DRAFT:
      draft = msg;
      return true;
    case AGENT_WORLD_ROOM_WRITE: {
      draft = undefined;
      const saved = writeRoom(msg);
      lastSave = saved;
      respond(msg.id, true, await saved);
      return true;
    }
    case AGENT_WORLD_ROOM_FORGET: {
      const unsaved = await discardUnsaved();
      respond(msg.id, true, unsaved ? { unsaved } : {});
      return true;
    }
    case AGENT_WORLD_ROOM_DOWNLOAD:
      await downloadRoom(msg.design, msg.fileName);
      return true;
    case AGENT_WORLD_ROOM_OPEN:
      try { respond(msg.id, true, await openRoom()); } catch (error) { respond(msg.id, false, undefined, messageOf(error)); }
      return true;
    case AGENT_WORLD_ROOM_UPLOAD:
      respond(msg.id, true, await uploadPiece(secrets, msg));
      return true;
    case AGENT_WORLD_ROOM_EXPORT:
      await exportRoomModel(msg.base64, msg.fileName);
      return true;
    case AGENT_WORLD_ROOM_BINDINGS:
      try {
        // The lists load only when a piece is picked in the designer.
        const { loadWorldRoomBindings } = await import("./worldRoomLists");
        respond(msg.id, true, await loadWorldRoomBindings(secrets));
      } catch (error) { respond(msg.id, false, undefined, messageOf(error)); }
      return true;
    case AGENT_WORLD_ROOM_SELL:
      await sellRoom(secrets, msg.design);
      return true;
    default:
      return false;
  }
}

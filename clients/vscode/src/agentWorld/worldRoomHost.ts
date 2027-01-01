import * as vscode from "vscode";
import {
  AGENT_WORLD_ROOM_BINDINGS, AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_OPEN, AGENT_WORLD_ROOM_READ,
  AGENT_WORLD_ROOM_SELL, AGENT_WORLD_ROOM_UPLOAD, AGENT_WORLD_ROOM_WRITE, WORLD_ROOM_BEFORE_FILE, WORLD_ROOM_FILE, WORLD_ROOM_STRUCTURE_FILE,
  type AgentWorldRoomReply, type AgentWorldRoomUploadReply,
} from "../panels/agentWorldFrames";
import {
  ROOM_DESIGN_FILE_MAX_BYTES, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, canvasRoomDesignFrom, isNewerRoomDesign, isRoomDesignDocument, isRoomDesignReadOnly, type CanvasRoomDesign,
} from "@builderforce/creation-canvas-contract";
import { getApiKey, getWebBaseUrl } from "../gateway/gateway";
import { logLine } from "../diagnostics/errorReporter";
import { ASSET_MAX_MODEL_BYTES } from "@builderforce/asset-limits";
import { byteSizeText } from "../shared/byteSizeText";
import { messageOf } from "../shared/messageOf";

/**
 * THE WORLD ROOM'S HOST — the VS Code half of the ONE Room designer's ports (`@builderforce/knowledge-graph-view/room-designer`),
 * the web canvas's storage, download and publish panel done the editor's way:
 *  - the design is kept in the workspace at `.builderforce/hq.room.json` (read when the World opens, written after each edit);
 *    a room that needs schema 3 is kept beside it in `hq.room.v3.json`, which extensions that would lose its levels never open;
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

function workspaceFolder(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

/** The workspace's `.builderforce/hq.room.json`, or undefined with no folder open. */
export function worldRoomUri(file: string = WORLD_ROOM_FILE): vscode.Uri | undefined {
  const folder = workspaceFolder();
  return folder && vscode.Uri.joinPath(folder, ...file.split("/"));
}

/** The file a design is kept in, by the version it needs. */
function roomFileFor(design: CanvasRoomDesign): string {
  return design.schemaVersion >= ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION ? WORLD_ROOM_STRUCTURE_FILE : WORLD_ROOM_FILE;
}

/** The file's name for a message: its last path segment. */
function nameOf(uri: vscode.Uri): string {
  return uri.path.split("/").pop() || uri.path;
}

/**
 * A `.room.json` read from disk (the workspace's own — perhaps a cloned repo's — or one the person picked), as the contract reads
 * it. Its size is checked BEFORE it is read, so a huge file never lands in the extension host's memory; a file that is not a room
 * design is refused. Only the normalised design (`canvasRoomDesignFrom`) ever reaches the webview, never the raw object.
 */
async function readRoomDesignFile(uri: vscode.Uri): Promise<CanvasRoomDesign> {
  const { size } = await vscode.workspace.fs.stat(uri);
  if (size > ROOM_DESIGN_FILE_MAX_BYTES) throw new Error(vscode.l10n.t("{0} is too big to be a room design.", nameOf(uri)));
  const parsed = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(uri))) as unknown;
  if (!isRoomDesignDocument(parsed)) throw new Error(vscode.l10n.t("{0} is not a room design.", nameOf(uri)));
  return canvasRoomDesignFrom(parsed);
}

async function writeJson(uri: vscode.Uri, value: unknown): Promise<void> {
  await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`));
}

function isMissing(error: unknown): boolean {
  return error instanceof vscode.FileSystemError && error.code === "FileNotFound";
}

/** The file the room is in now: the schema 3 one when it is there, else the one every version reads. */
async function storedRoomFile(): Promise<string> {
  const structured = worldRoomUri(WORLD_ROOM_STRUCTURE_FILE);
  if (!structured) return WORLD_ROOM_FILE;
  try {
    await vscode.workspace.fs.stat(structured);
  } catch (error) {
    if (isMissing(error)) return WORLD_ROOM_FILE;
    throw error;
  }
  return WORLD_ROOM_STRUCTURE_FILE;
}

/** The stored design, or null when there is none yet. A file that is there but unreadable is an error, not "none". */
async function readRoom(): Promise<AgentWorldRoomReply> {
  const file = await storedRoomFile();
  const uri = worldRoomUri(file);
  if (!uri) return { design: null };
  try {
    return { design: await readRoomDesignFile(uri) };
  } catch (error) {
    if (isMissing(error)) return { design: null };
    throw new Error(vscode.l10n.t("{0} could not be read: {1}", file, messageOf(error)));
  }
}

/** Whether a newer client (another window, a pull) wrote the file since the World read it. One that cannot be read holds nothing to keep. */
async function storedRoomIsNewer(uri: vscode.Uri): Promise<boolean> {
  try {
    return isRoomDesignReadOnly(await readRoomDesignFile(uri));
  } catch (error) {
    if (!isMissing(error)) logLine(`[agent world] ${nameOf(uri)} could not be read before saving over it: ${messageOf(error)}`);
    return false;
  }
}

const beforeUri = (folder: vscode.Uri): vscode.Uri => vscode.Uri.joinPath(folder, ...WORLD_ROOM_BEFORE_FILE.split("/"));

/** The room a file replaced, while it is kept. One that cannot be read never holds up the room itself. */
async function readRoomBefore(): Promise<Pick<AgentWorldRoomReply, "before">> {
  const folder = workspaceFolder();
  if (!folder) return {};
  try {
    return { before: await readRoomDesignFile(beforeUri(folder)) };
  } catch (error) {
    if (!isMissing(error)) logLine(`[agent world] ${WORLD_ROOM_BEFORE_FILE} could not be read: ${messageOf(error)}`);
    return {};
  }
}

/** Keep the room about to be replaced (null: forget it; undefined: leave what is kept). */
async function keepRoomBefore(folder: vscode.Uri, before: unknown): Promise<void> {
  if (isRoomDesignDocument(before)) return writeJson(beforeUri(folder), canvasRoomDesignFrom(before));
  if (before !== null) return;
  try { await vscode.workspace.fs.delete(beforeUri(folder)); } catch (error) { if (!isMissing(error)) throw error; }
}

async function writeRoom(design: unknown, before: unknown): Promise<void> {
  const folder = workspaceFolder();
  if (!folder || !isRoomDesignDocument(design)) return;
  const storedFile = await storedRoomFile();
  const stored = worldRoomUri(storedFile);
  // What lands on disk is the design as the contract reads it: no stray keys, no out-of-range floor, whatever the webview sent.
  const next = canvasRoomDesignFrom(design);
  const file = roomFileFor(next);
  const uri = worldRoomUri(file);
  if (!stored || !uri) return;
  // A newer client's room holds fields this one never read: writing it back would lose them.
  if (isNewerRoomDesign(design.schemaVersion) || await storedRoomIsNewer(stored)) {
    throw new Error(vscode.l10n.t("This room was saved by a newer version, so it can only be viewed here. Update to change it."));
  }
  const segments = WORLD_ROOM_FILE.split("/");
  await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(folder, ...segments.slice(0, -1)));
  // First the way back: if it cannot be stored, nothing is written over.
  await keepRoomBefore(folder, before);
  await writeJson(uri, next);
  // Back below schema 3: the schema 3 file goes last, so until the new design is on disk the room is still the old one.
  if (storedFile !== file && storedFile === WORLD_ROOM_STRUCTURE_FILE) await vscode.workspace.fs.delete(stored);
}

let saving: Promise<void> = Promise.resolve();

/** One save at a time: a save may touch both files, and two at once could leave the older room in force. */
function saveRoom(design: unknown, before: unknown): Promise<void> {
  const saved = saving.then(() => writeRoom(design, before));
  saving = saved.catch(() => undefined); // The caller reports it; the next save still runs.
  return saved;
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
  if (target) await writeJson(target, canvasRoomDesignFrom(design));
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
  return { design: uri ? await readRoomDesignFile(uri) : null };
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
      try { respond(msg.id, true, { ...(await readRoom()), ...(await readRoomBefore()) }); } catch (error) { respond(msg.id, false, undefined, messageOf(error)); }
      return true;
    case AGENT_WORLD_ROOM_WRITE:
      try {
        await saveRoom(msg.design, msg.before);
      } catch (error) {
        logLine(`[agent world] ${WORLD_ROOM_FILE} could not be written: ${messageOf(error)}`);
        void vscode.window.showWarningMessage(vscode.l10n.t("{0} could not be saved: {1}", WORLD_ROOM_FILE, messageOf(error)));
      }
      return true;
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

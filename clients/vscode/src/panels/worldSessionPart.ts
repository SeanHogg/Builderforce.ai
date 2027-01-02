import * as vscode from "vscode";
import type { WorkspaceCanvasSession } from "../workspace/workspaceSession";
import { leaveSessionEverywhere } from "../workspace/workspaceSurface";
import type { BrainInbound } from "../workspace/workspaceSurfaceTypes";
import { openedAt } from "../workspace/openedAt";
import { sessionToEnter } from "../workspace/sessionToEnter";
import { isAllSessions, queryOfPath, sessionOfPath } from "./canvasPath";
import type { WorldPanelPart } from "./worldPanelPart";
import { askWorldChat } from "./worldPlaceActions";
import type { WorldPlace } from "./worldPlaceProtocol";

/** What the World's sessions need of the panel that shows them. */
interface SessionStage {
  place(): WorldPlace | undefined;
  showPlace(place: WorldPlace): void;
  clearPlace(): void;
  /** The World is in this session from now on. */
  enter(session: WorkspaceCanvasSession): void;
}

/** The session the World shows as a record, when it shows one. */
const recordedSession = (place: WorldPlace | undefined): string | undefined =>
  place?.kind === "work" && place.record.kind === "session" ? place.record.id : undefined;

/** The sessions of the World, as the panel goes in and out of them. */
export function worldSessionPart(ctx: vscode.ExtensionContext, stage: SessionStage): WorldPanelPart {
  /**
   * An address of the canvas followed from inside the World: a session is entered here, and the whole canvas is the World's own list of
   * sessions. False for every other address, which goes the way all of them do (`navigateFromCanvas`).
   */
  async function go(path: string, onDevice: boolean): Promise<boolean> {
    const sessionId = sessionOfPath(path);
    if (!sessionId) {
      if (!isAllSessions(path)) return false;
      stage.showPlace({ kind: "sessions" });
      return true;
    }
    const session = await sessionToEnter(ctx, sessionId, onDevice);
    if (!session) return true;
    // A session opened as a record is left: the World is in this one now.
    if (recordedSession(stage.place()) !== undefined) stage.clearPlace();
    const query = queryOfPath(path);
    stage.enter(openedAt(session, { query }));
    // What the address says to Brain is said in the host's chat: there is none in the World.
    const prompt = new URLSearchParams(query).get("prompt")?.trim();
    if (prompt) await askWorldChat(ctx, { text: prompt, send: true, ...(session.durable ? { sessionId: session.id } : {}) });
    return true;
  }

  return {
    async handle(msg) {
      if (msg.type === "canvas.navigate" && typeof msg.path === "string") return go(msg.path, msg.onDevice === true);
      if (msg.type !== "session.gone" || typeof msg.sessionId !== "string") return false;
      // Who was in it is in the whole World now, as on the web.
      if (recordedSession(stage.place()) === msg.sessionId) stage.clearPlace();
      await leaveSessionEverywhere(ctx, msg.sessionId);
      return true;
    },
  };
}

/** What the World hands over to the editor: a question for its chat, and a session to open beside the World. True when `msg` was one. */
export async function handOverFromWorld(ctx: vscode.ExtensionContext, msg: BrainInbound): Promise<boolean> {
  if (msg.type === "agentWorld.ask" && typeof msg.text === "string") {
    await askWorldChat(ctx, { text: msg.text, send: msg.send === true, agent: msg.agent, ...(typeof msg.canvasOf === "string" ? { sessionId: msg.canvasOf } : {}) });
    return true;
  }
  // An object's own canvas, asked for from inside the World. The API decides whether this person may open that session.
  if (msg.type !== "agentWorld.openRecord" || typeof msg.canvasOf !== "string") return false;
  await vscode.commands.executeCommand("builderforce.openCreationSessionItem",
    { id: msg.canvasOf, ...(typeof msg.focusId === "string" ? { focusId: msg.focusId } : {}), ...(msg.chat === true ? { chat: true } : {}) });
  return true;
}

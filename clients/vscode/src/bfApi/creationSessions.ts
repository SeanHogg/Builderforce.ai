import type * as vscode from "vscode";
import { createHash } from "node:crypto";
import { canvasRoomDesignFrom, type CanvasRoomDesign } from "@builderforce/creation-canvas-contract";
import { notSignedInError } from "./notSignedIn";
import { authed } from "./transport";

/** Create a durable unified Canvas session from the editor. */
export async function createCreationSession(
  secrets: vscode.SecretStorage,
  prompt: string,
): Promise<{ id: string; title: string; revision: number }> {
  const result = await authed<{ session: { id: string; title: string; revision: number } }>(secrets, "/api/creation-sessions", {
    method: "POST",
    body: JSON.stringify({ title: prompt.trim().slice(0, 80) || "Untitled session", initialPrompt: prompt.trim() }),
  });
  if (!result?.session) throw notSignedInError();
  return result.session;
}

/**
 * The `Idempotency-Key` of one room sale: a hash of the design as the contract reads it, so selling the same room twice (a double
 * click, a retry) replays the first board and its room card instead of making a second one. A changed room is a new key.
 */
export function roomSaleKey(roomDesign: CanvasRoomDesign): string {
  return `room-sale:${createHash("sha256").update(JSON.stringify(roomDesign)).digest("hex").slice(0, 32)}`;
}

/**
 * A board holding ONE room, to sell it from (the World's Sell): the create-session route seeds the room card from `roomDesign`
 * (read by the contract's reader server-side) and names it, so the canvas's publish panel can list that card. The design is
 * normalised here too, so the key and the body are the same room. `roomObjectId` is null when the API answered no room card
 * (the caller says so in the person's words).
 */
export async function createRoomSaleSession(
  secrets: vscode.SecretStorage,
  roomDesign: unknown,
  title: string,
): Promise<{ sessionId: string; roomObjectId: string | null }> {
  const design = canvasRoomDesignFrom(roomDesign);
  const result = await authed<{ session: { id: string }; roomObjectId?: string }>(secrets, "/api/creation-sessions", {
    method: "POST",
    headers: { "Idempotency-Key": roomSaleKey(design) },
    body: JSON.stringify({ title, roomDesign: design }),
  });
  if (!result?.session) throw notSignedInError();
  return { sessionId: result.session.id, roomObjectId: result.roomObjectId ?? null };
}

export interface BfCreationSessionSummary {
  id: string;
  title: string;
  revision: number;
  lastActivityAt: string;
  status?: "active" | "archived";
  pinned?: boolean;
  unread?: boolean;
  collaboratorCount?: number;
  /**
   * The board's card face, as `buildPreview` writes it
   * (`api/src/application/creation/creationGraphWriter.ts`).
   *
   * `resourceType` / `resourceId` were always in the payload and were simply not
   * declared here. They are what says WHICH record a card stands for, and the
   * sessions list needs them: a chat this board already holds a card for must not
   * also get a row of its own, because both open the same panel on the same
   * conversation. See `sessionsLibrary.ts`.
   */
  preview?: { objects?: Array<{ status?: string; resourceType?: string | null; resourceId?: string | null }> } | null;
}

export async function listCreationSessions(secrets: vscode.SecretStorage): Promise<BfCreationSessionSummary[]> {
  const result = await authed<{ sessions: BfCreationSessionSummary[] }>(secrets, "/api/creation-sessions?limit=50");
  return result?.sessions ?? [];
}

import { randomUUID } from "node:crypto";
import * as vscode from "vscode";
import * as bfApi from "../bfApi";
import { currentCapabilityInputs } from "../tools/capabilityContext";
import { networkDenied } from "../tools/capabilityStates";
import { sessionName } from "../sessions/sessionName";
import { messageOf } from "../shared/messageOf";
import { onceLatch } from "../shared/onceLatch";
import { reportExtensionError } from "../diagnostics/errorReporter";

/** Gates the "could not load your Canvas sessions" toast to once per extension-host session. */
const offlineWarningLatch = onceLatch();

/**
 * THE BOARD THIS EDITOR WORKS IN.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────────
 * The chat panel never needed one: a conversation was its own thing, in its own
 * tab, with nothing behind it. Now chat is a SURFACE of the canvas
 * (`frontend/src/lib/canvasSurfaces.ts` — "the zero-object case of the board"),
 * so opening chat means opening a board and standing its graph down. Something has
 * to answer WHICH board, and it must answer the same way every time: landing in a
 * brand-new empty session each time somebody opens their chat would quietly scatter
 * one person's work across dozens of boards.
 *
 * So the answer is remembered per workspace. `Open Chat` twice returns to the same
 * conversation and the same objects behind it — which is what a person who never
 * closed the panel expects — while `Open Canvas` with a prompt still creates a new
 * board deliberately, by passing its id in.
 *
 * ── SIGNED OUT ───────────────────────────────────────────────────────────────
 * There is nothing to create server-side and nothing to remember across machines,
 * but the panel must still render: an on-device model runs on the user's own
 * hardware and gating them out of it would be absurd (the same argument the sign-in
 * gate in `WorkspaceApp` makes). So a LOCAL id is minted and the canvas is mounted
 * against it, as a guest's is on the web: the board is kept on this device, and the
 * workspace takes it once the person signs in (webview `useDraftClaim`).
 */

export interface WorkspaceCanvasSession {
  id: string;
  title: string;
  /** False for a signed-out board, which exists only inside this panel. */
  durable: boolean;
  /** The workspace this saved board was resolved in. Once the person works in another, the panel leaves it. */
  tenantId?: number;
  /** The object this opening selects. */
  focusId?: string;
  /** The query of the address it was opened by. */
  query?: string;
  /** This opening shows the session's conversation too. */
  chat?: boolean;
  /** Which opening asked for these: the same one asked for again is followed again (`openedAt`). */
  focusRequest?: number;
}

/** Where the remembered board id lives. Workspace-scoped: two projects open in two
 *  windows are two pieces of work and should not share a canvas. */
const REMEMBERED_KEY = "builderforce.workspaceCanvasSession";

/** A stable local id for a signed-out board, so a reload does not start a new one. */
const LOCAL_KEY = "builderforce.localCanvasSession";

/** The draft a workspace took and may not have saved yet: where a signed-in person goes on while no saved session can be reached. */
const BOUND_KEY = "builderforce.boundCanvasDraft";

/**
 * Resolve the board to open.
 *
 * `explicitId` wins — a command that already knows which board it means (a session
 * picked from the tree, a `/create/<id>` link followed out of the canvas, a brand-new
 * board created from a prompt) is not asking this module to choose.
 */
export async function workspaceCanvasSession(
  ctx: vscode.ExtensionContext,
  explicitId?: string,
): Promise<WorkspaceCanvasSession> {
  if (explicitId) {
    await remember(ctx, explicitId);
    return saved({ id: explicitId, title: vscode.l10n.t("Creation Session") });
  }

  // The capability check comes FIRST (PRD 41 A5): with the platform denied nothing is attempted, so
  // a timeout is never the way this degrades.
  if (networkDenied(currentCapabilityInputs())) return localSession(ctx);
  const signedIn = !!(await bfApi.getTenantJwt(ctx.secrets));
  if (!signedIn) return localSession(ctx);

  try {
    const last = await lastSavedSession(ctx);
    if (last) {
      await remember(ctx, last.id);
      return last;
    }
    const created = await bfApi.createCreationSession(ctx.secrets, "");
    await remember(ctx, created.id);
    return saved(created);
  } catch (error) {
    // Offline, or the gateway is refusing. A local board still renders and still runs
    // an on-device model, which beats a panel that says nothing at all — but the
    // degrade is REPORTED rather than silent: a signed-in user handed an empty local
    // board sees exactly what "the canvas doesn't load" looks like, with nothing
    // anywhere saying the session lookup was refused.
    console.error("[builderforce] could not resolve a Canvas session; falling back to a local board", error);
    void reportExtensionError(error, { operation: "workspace:canvasSession", level: "warning" });
    // Offline must be quiet: two panels resolve a session on every open, so the toast is
    // shown at most once per extension-host session; later fallbacks only log.
    if (offlineWarningLatch()) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t(
          "BuilderForce: could not load your Canvas sessions ({0}). Showing a local session — your conversation is unaffected.",
          messageOf(error),
        ),
      );
    }
    return await boundDraft(ctx) ?? localSession(ctx);
  }
}

/** The saved board this workspace was last in, without making one. Undefined when there is none, or no network to ask over. */
export async function lastSavedSession(ctx: vscode.ExtensionContext): Promise<WorkspaceCanvasSession | undefined> {
  if (networkDenied(currentCapabilityInputs())) return undefined;
  // The existence check is the point: a remembered id that was since deleted (or belongs to a workspace the
  // user has left) would mount a canvas that 404s on its first read, with no way back.
  const remembered = ctx.workspaceState.get<string>(REMEMBERED_KEY);
  const active = (await bfApi.listCreationSessions(ctx.secrets)).filter((session) => session.status !== "archived");
  const match = remembered ? active.find((session) => session.id === remembered) : undefined;
  if (match) return saved(match);
  // No remembered board, or it is gone: the most recently touched one is the best
  // guess at "where I was working", and is what the web library would show first.
  const [latest] = active;
  return latest && saved(latest);
}

/**
 * The board an open panel works in NOW. Signed out, a saved board cannot be read, so the panel works in this workspace's local
 * draft, as a guest does on the web. So it does where its draft was taken by a workspace: that one is not the next person's. A board
 * of a workspace the person has left gives way to one of the workspace they are in, unless that one cannot be acted in at the moment.
 */
export async function sessionInForce(
  ctx: vscode.ExtensionContext,
  session: WorkspaceCanvasSession,
  signedIn: boolean,
): Promise<WorkspaceCanvasSession> {
  if (!session.durable) return signedIn || ctx.workspaceState.get<string>(LOCAL_KEY) === session.id ? session : localSession(ctx);
  if (!signedIn) return localSession(ctx);
  const tenantId = bfApi.workspaceTenantId();
  if (tenantId === undefined || tenantId === session.tenantId || bfApi.workspacePark()) return session;
  // Opened before the workspace was known, it is one of this workspace, and is left like any other after a switch.
  return session.tenantId === undefined ? { ...session, tenantId } : workspaceCanvasSession(ctx);
}

/** Whether this is the folder's own draft, also where nothing was put on it yet. */
export const isFolderDraft = (ctx: vscode.ExtensionContext, id: string): boolean => ctx.workspaceState.get<string>(LOCAL_KEY) === id;

/** The draft is no longer this folder's signed-out one: the next person who is signed out gets a new one. */
export async function giveUpDraft(ctx: vscode.ExtensionContext, draftId: string): Promise<void> {
  if (ctx.workspaceState.get<string>(LOCAL_KEY) === draftId) await ctx.workspaceState.update(LOCAL_KEY, undefined);
}

/** The draft a workspace took was deleted: nobody goes on with it there. */
export async function forgetBoundDraft(ctx: vscode.ExtensionContext, draftId: string): Promise<void> {
  if (ctx.workspaceState.get<{ id: string }>(BOUND_KEY)?.id === draftId) await ctx.workspaceState.update(BOUND_KEY, undefined);
}

/** The draft that was given up is this folder's again: something was put on it meanwhile. */
export async function takeUpDraft(ctx: vscode.ExtensionContext, draftId: string): Promise<void> {
  await ctx.workspaceState.update(LOCAL_KEY, draftId);
}

/** A workspace took the draft. It may still wait there, for the plan or the connection, and is that workspace's alone. */
export async function draftBound(ctx: vscode.ExtensionContext, draftId: string): Promise<void> {
  await giveUpDraft(ctx, draftId);
  await ctx.workspaceState.update(BOUND_KEY, { id: draftId, tenantId: bfApi.workspaceTenantId(), userId: await bfApi.getCurrentUserId(ctx.secrets) });
}

/** The workspace has saved the draft as `savedId`: the panels stay on it, now as a saved board. */
export async function savedDraft(ctx: vscode.ExtensionContext, draft: WorkspaceCanvasSession, savedId: string): Promise<WorkspaceCanvasSession> {
  await giveUpDraft(ctx, draft.id);
  await ctx.workspaceState.update(BOUND_KEY, undefined);
  await remember(ctx, savedId);
  return saved({ id: savedId, title: draft.title });
}

/** Another draft than `draftId`, and the same one for every panel that asks. */
export async function newDraftSession(ctx: vscode.ExtensionContext, draftId: string): Promise<WorkspaceCanvasSession> {
  await giveUpDraft(ctx, draftId);
  const bound = await boundDraft(ctx);
  return bound && bound.id !== draftId ? bound : localSession(ctx);
}

/** The draft of this person that the workspace in force took, while it is not saved. */
async function boundDraft(ctx: vscode.ExtensionContext): Promise<WorkspaceCanvasSession | undefined> {
  const bound = ctx.workspaceState.get<{ id: string; tenantId?: number; userId: string | null }>(BOUND_KEY);
  if (bound?.tenantId === undefined || bound.tenantId !== bfApi.workspaceTenantId() || !bound.userId) return undefined;
  return bound.userId === await bfApi.getCurrentUserId(ctx.secrets) ? draftSession(bound.id) : undefined;
}

/**
 * The session a person enters from the canvas: one on the World's ground, or one just made. Signed out it is a draft of this device,
 * and this folder's own from then on.
 */
export async function enterSession(ctx: vscode.ExtensionContext, id: string, signedIn: boolean): Promise<WorkspaceCanvasSession> {
  if (signedIn) return workspaceCanvasSession(ctx, id);
  await takeUpDraft(ctx, id);
  return draftSession(id);
}

/** The saved board this folder comes back to. */
export async function remember(ctx: vscode.ExtensionContext, id: string): Promise<void> {
  await ctx.workspaceState.update(REMEMBERED_KEY, id);
}

/** A board of the workspace in force. */
function saved({ id, title }: { id: string; title: string }): WorkspaceCanvasSession {
  const tenantId = bfApi.workspaceTenantId();
  return { id, title: sessionName(title), durable: true, ...(tenantId !== undefined ? { tenantId } : {}) };
}

/** The signed-out board: minted once per workspace and kept, so a reload returns to
 *  the same conversation rather than starting a fresh empty one. Its id is the one it keeps when the workspace
 *  takes it, as on the web. (An id an earlier version minted, `local-…`, is replaced in the webview: `panelInit`.) */
function localSession(ctx: vscode.ExtensionContext): WorkspaceCanvasSession {
  let id = ctx.workspaceState.get<string>(LOCAL_KEY);
  if (!id) {
    id = randomUUID();
    void ctx.workspaceState.update(LOCAL_KEY, id);
  }
  return draftSession(id);
}

const draftSession = (id: string): WorkspaceCanvasSession => ({ id, title: vscode.l10n.t("BuilderForce"), durable: false });

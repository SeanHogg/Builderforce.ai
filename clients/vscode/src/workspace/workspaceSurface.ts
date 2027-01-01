import * as vscode from "vscode";
import { routeRunAutoApprove, routeRunConfirm, routeRunPause, routeRunSteer, routeRunStart, routeRunStop } from "../agents/runVerbRouter";
import { logLine } from "../diagnostics/errorReporter";
import { getEditorContext, watchEditorContext } from "../context/editorContext";
import { detectPendingChanges, watchPendingChanges } from "../git/gitChanges";
import { hostPageEngines } from "../panels/pageEngineBridge";
import type { WorkspaceCanvasSession } from "./workspaceSession";
import { WorkspaceDraft } from "./workspaceDraft";
import { postToWebview, respondToWebview, type WebviewOwner } from "../panels/webviewHostBridge";
import { buildWorkspaceInit, type WorkspaceEntrySurface } from "./workspaceInit";
import { createLateRepushLimit } from "./initBudget";
import { LocalFetchProxy } from "../tools/localFetchProxy";
import { hostAttachmentIngress } from "../host/hostIngress";
import type { ComposerCommandsInit } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { COMPOSER_COMMANDS_FRAME, type ComposerCommandsFrame } from "../panels/bridgeProtocol";
import { messageOf } from "../shared/messageOf";
import { openAgentSettings } from "../agents/openAgentSettings";
import { localAgentServices } from "../agents/localAgentServices";
import { writeAgentFlow } from "../agents/agentFlowSettings";
import { handleFailoverMessage } from "./workspaceFailoverHandlers";
import { handlePreferenceMessage } from "./workspacePreferenceHandlers";
import { handleOpenMessage } from "./workspaceOpenHandlers";
import { handleRequestMessage } from "./workspaceRequestHandlers";
import { handleEnvironmentMessage, launcherEnvironmentsFrame } from "./workspaceEnvironmentHandlers";
import { registerLauncherEnvironments } from "../composerCommands/launcherEnvironments";
import { launcherEnvironmentText } from "../composerCommands/launcherEnvironmentText";
import type {
  BrainInbound,
  BrainIntent,
  SurfaceHandlerEnv,
  WorkspaceSurfaceHooks,
  WorkspaceSurfaceHost,
} from "./workspaceSurfaceTypes";

let hooks: WorkspaceSurfaceHooks = {};
const live = new Set<WorkspaceSurface>();

/** Wire host callbacks once (from `activate`) so every surface can refresh the trees. */
export function configureWorkspaceSurfaces(next: WorkspaceSurfaceHooks): void {
  hooks = next;
  registerSurfaceLauncherEnvironments();
}

/** Re-push init (token/grounding/model/labels) to every live surface — e.g. after sign-in. */
export function refreshWorkspaceSurfaces(): void {
  for (const surface of live) surface.refresh();
}

/** A chat deleted from the Sessions tree: a surface leaves it only if it is the one open. */
export function notifyChatDeleted(chatId: number): void {
  for (const surface of live) surface.post({ type: "chat.deleted", chatId });
}

/** The `/` menu's help model was recomputed: every live surface replaces the one its `init` carried. */
export function notifyComposerCommands(composerCommands: ComposerCommandsInit): void {
  const frame: ComposerCommandsFrame = { type: COMPOSER_COMMANDS_FRAME, composerCommands };
  for (const surface of live) surface.post(frame);
}

/** A launcher environment appeared, left or changed: every live surface replaces the list its Environments panel shows. */
export function notifyLauncherEnvironments(): void {
  const frame = launcherEnvironmentsFrame();
  for (const surface of live) surface.post(frame);
}

/** What the last `configureWorkspaceSurfaces` registered for the launcher environments (released when it is configured again). */
let launcherEnvironmentRegistration: Array<{ dispose(): unknown }> = [];

/** The launcher environments push to every live surface, judged by this window's workspace trust, worded in the editor's language. */
function registerSurfaceLauncherEnvironments(): void {
  launcherEnvironmentRegistration.forEach((registration) => registration.dispose());
  launcherEnvironmentRegistration = [];
  registerLauncherEnvironments({ subscriptions: launcherEnvironmentRegistration }, { notify: notifyLauncherEnvironments, trusted: () => vscode.workspace.isTrusted, text: launcherEnvironmentText() });
}

/**
 * The workspace surface — the bundled React app (the SAME <BrainTimeline> +
 * brain-embedded core the web app uses, plus the board) bridged to the extension host.
 * It is HOST-AGNOSTIC: the editor tab (`BuilderForcePanel`) and the secondary-sidebar
 * chat view (`BuilderForceChatViewProvider`) each own one and differ only in the
 * VS Code object around the webview, so the chat behaves identically in both.
 *
 * The React app reaches the gateway/API directly (CORS allows the
 * `vscode-webview://` origin). What crosses this bridge is what only the privileged
 * host can do: run the agent loop, touch the workspace and editor, proxy on-device
 * model runtimes, and mint the tenant token.
 *
 * This class owns the surface's lifecycle and the run verbs; the stateless message groups
 * (`workspaceOpenHandlers`, `workspaceRequestHandlers`, `workspaceFailoverHandlers`) answer the rest.
 */
export class WorkspaceSurface implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly localFetch: LocalFetchProxy;
  /** The local draft, while the session is one. */
  private readonly draft: WorkspaceDraft;
  /** Intents received before the webview can receive them. */
  private readonly pendingIntents: BrainIntent[] = [];
  private ready = false;
  /** Stops relaying the host's runs to this surface (set while the webview is attached). */
  private detachRuns?: () => void;
  /** Detaches this webview's page engines (WebGPU models) from the host's routes. */
  private detachPageEngines?: () => void;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly host: WorkspaceSurfaceHost,
    /** The board for a canvas surface. Sidebar chat opens its board separately. */
    private session: WorkspaceCanvasSession | undefined,
    /** Which surface the LAST entry asked for. */
    private surfaceRequest: WorkspaceEntrySurface,
    intent?: BrainIntent,
  ) {
    if (intent) this.pendingIntents.push(intent);
    this.localFetch = new LocalFetchProxy(ctx.secrets, host.webview);
    this.draft = new WorkspaceDraft(ctx, {
      session: () => this.session,
      show: (next) => { this.session = next; this.refresh(); },
      respond: (id, ok, result) => this.respond(id, ok, result),
    });
    live.add(this);
    this.disposables.push(
      this.localFetch,
      this.draft,
      // The canvas picks its palette from the editor theme; re-push init so a theme
      // switch is reflected without reopening the surface.
      vscode.window.onDidChangeActiveColorTheme(() => this.refresh()),
      // Keep the React app's editor context live: whenever the active file, selection,
      // or open tabs change, push a fresh snapshot so the agent always knows what the
      // user is looking at (the same context seeded in `init`).
      watchEditorContext(() => this.pushEditorContext()),
      // Keep the chat's pending-changes bar live: a stage, a commit, a checkout or one
      // of this surface's own mutating tools changes what is waiting for review, and the
      // conversation is where the user is looking when it happens.
      watchPendingChanges(() => void this.pushPendingChanges()),
    );
  }

  /** Re-push init (token / project / model / labels). A user- or host-initiated push starts
   *  the late re-push budget afresh; a late re-push itself goes through `sendInit` directly. */
  refresh(): void {
    if (this.host.boardBeside && !this.ready) return;
    this.lateRepush.reset();
    void this.sendInit();
  }

  /**
   * Point the surface at a (possibly different) surface or board.
   *
   * Re-pushing init is the whole mechanism: the webview reads `surface` as the entry's
   * request and the canvas honours it above its own stored preference (see
   * `initialSurface` in `CreationCanvas`).
   */
  switchTo(surface: WorkspaceEntrySurface, session: WorkspaceCanvasSession): void {
    this.surfaceRequest = surface;
    this.session = session;
    this.refresh();
  }

  /** Post a host-driven intent to the React app (new / focus / task / seed). */
  sendIntent(intent: BrainIntent): void {
    if (!this.ready) {
      this.pendingIntents.push(intent);
      return;
    }
    this.post({ type: "intent", intent });
  }

  /** Fire-and-forget post to the webview. */
  post(msg: unknown): void {
    postToWebview(this.host.webview, msg, this.host.owner);
  }

  private respond(id: string | undefined, ok: boolean, result?: unknown, error?: string): void {
    respondToWebview(this.host.webview, id, ok, result, error);
  }

  /** What the stateless handler groups need from this surface. */
  private handlerEnv(): SurfaceHandlerEnv {
    return {
      ctx: this.ctx,
      hooks,
      respond: (id, ok, result, error) => this.respond(id, ok, result, error),
      post: (msg) => this.post(msg),
    };
  }

  /** This surface's message handling. The host-owned shared cases (`token.refresh`,
   *  `signin`, …) are answered by `handleSharedHostMessage` BEFORE this runs. */
  async handle(msg: BrainInbound): Promise<void> {
    switch (msg.type) {
      case "ready":
        this.ready = false;
        // Watch the host-owned runs from this surface: a reopened one is brought up to
        // date on every live run the moment it asks. Re-attached on each `ready` (a
        // webview reload is a fresh mirror), never twice at once.
        this.detachRuns?.();
        this.detachRuns = hooks.runHost?.attach({ post: (m) => this.post(m) });
        // This webview runs the page engines (WebGPU `bfi`, WebLLM); offer them to the
        // host's pinned and local-first routes for as long as it is up.
        this.detachPageEngines?.();
        this.detachPageEngines = this.host.offersPageEngines === false
          ? undefined
          : hostPageEngines.attach({ post: (m) => this.post(m) });
        // A reloaded webview abandoned any model load it was streaming.
        hooks.modelFiles?.release(this);
        this.lateRepush.reset();
        await this.sendInit(this.host.boardBeside);
        if (!live.has(this)) break;
        this.ready = true;
        for (const intent of this.pendingIntents.splice(0)) this.sendIntent(intent);
        if (this.host.boardBeside) void this.sendInit();
        break;
      // The run verbs, forwarded to the host-owned loop. `run.start` is fire-and-forget
      // here: the host answers with `run.settled` / `run.failed` when the loop ends,
      // which can be minutes later — far past any request timeout.
      case "run.start":
        routeRunStart(msg.run, hooks);
        break;
      case "run.stop":
        routeRunStop(msg.chatId, hooks);
        break;
      case "run.pause":
        routeRunPause(msg.chatId, msg.paused === true, hooks);
        break;
      case "run.confirm":
        routeRunConfirm(msg.chatId, msg.ok === true, hooks);
        break;
      // The composer's local-agent picker: register one in the settings, or look for newly installed ones (the registry's change re-pushes init).
      case "localAgents.manage":
        void openAgentSettings();
        break;
      case "localAgents.refresh":
        localAgentServices(this.ctx).registry.refresh();
        break;
      // The composer's Agents menu: persist the policy; the setting's change re-pushes `init` (extension.ts), so every surface agrees.
      case "agentFlow.set":
        void writeAgentFlow(msg.policy).catch((error) => logLine(`[agent flow] could not save the policy: ${messageOf(error)}`));
        break;
      case "run.steer":
        routeRunSteer(msg, hooks, (text, files) => hostAttachmentIngress(this.ctx.secrets).withInlined(text, files));
        break;
      case "run.clearError":
        if (typeof msg.chatId === "number") hooks.runHost?.clearError(msg.chatId);
        break;
      case "run.resync":
        if (typeof msg.chatId === "number") hooks.runHost?.resync(msg.chatId);
        break;
      // A dismiss, or the ack of a run the webview resumed through the composer: ONE idempotent journal write.
      case "run.acknowledgeInterrupted":
        if (typeof msg.runId === "string") void hooks.runHost?.acknowledgeInterrupted?.(msg.runId);
        break;
      // Scoped to the chat the surface is showing: several chats run at once out in the
      // host, and a switch flipped in one must not answer a confirm parked in another.
      case "run.autoApprove":
        routeRunAutoApprove(msg.chatId, msg.on === true, hooks);
        break;
      case "project.select":
        hooks.onSelectProject?.(typeof msg.projectId === "number" ? msg.projectId : null);
        break;
      case "chats.changed":
        hooks.onChatsChanged?.();
        break;
      case "platform.write":
        hooks.onPlatformWrite?.(typeof msg.name === "string" ? msg.name : "");
        break;
      // The webview switched to (or created / renamed) the chat it is showing; the
      // host decides what that means for its chrome (a per-session tab re-keys).
      case "session.meta":
        this.host.onSessionMeta?.(
          typeof msg.chatId === "number" ? msg.chatId : undefined,
          typeof msg.title === "string" ? msg.title : undefined,
        );
        break;
      case "llm.fetch":
        void this.localFetch.fetch(msg);
        break;
      case "llm.abort":
        this.localFetch.abort(msg.id);
        break;
      // The webview answering the host's page-engine requests (see pageEngineBridge.ts).
      case "pageEngine.probed":
      case "pageEngine.chunk":
      case "pageEngine.end":
      case "pageEngine.error":
      case "pageEngine.alive":
        hostPageEngines.receive(msg);
        break;
      case "modelFile.prewarm":
        // A failed or absent host cannot grant permission to start a second engine.
        this.respond(msg.id, true, await hooks.prewarmModel?.().catch(() => true) ?? true);
        break;
      // The webview's bfi model store, backed by the host's file cache (hostBfi/modelFileServer.ts).
      case "modelFile.status":
      case "modelFile.open":
      case "modelFile.read":
      case "modelFile.remove":
      case "modelFile.download":
      case "modelFile.support":
      case "modelFile.close":
      case "modelFile.cancel":
        hooks.modelFiles?.handle(msg, {
          respond: (id, ok, result, error) => this.respond(id, ok, result, error),
          post: (m) => this.post(m),
          owner: this,
        });
        break;
      default: {
        // Everything stateless: the open/command messages, the request/response ones and the failover preference.
        const env = this.handlerEnv();
        if (await this.draft.handle(msg)) break;
        if (await handleOpenMessage(msg, env)) break;
        if (await handleRequestMessage(msg, env)) break;
        if (await handleEnvironmentMessage(msg, env)) break;
        if (await handleFailoverMessage(msg, env)) break;
        await handlePreferenceMessage(msg, env);
      }
    }
  }

  /**
   * Push the live editor context (active file / selection / open tabs / workspace
   * root / git) to the React app. Driven by `watchEditorContext`, which also fires on
   * repository state changes, so a branch checkout re-pushes the branch the agent is
   * told it is working on.
   */
  private pushEditorContext(): void {
    const editorContext = getEditorContext();
    this.post({
      type: "editorContext",
      editorContext,
      // Mirrored at the top level so consumers reading workspace/git state off the
      // init payload see the same fields on every update.
      workspaceRoot: editorContext?.workspaceRoot,
      git: editorContext?.git,
    });
  }

  /**
   * Push the workspace's uncommitted work to the React app, so the chat states that a
   * turn left code on disk instead of leaving the transcript as the only record of it.
   * Same read the Changes sidebar renders — one count, two surfaces.
   */
  private async pushPendingChanges(): Promise<void> {
    this.post({ type: "pendingChanges", pendingChanges: await detectPendingChanges() });
  }

  /** The latest `init` being built: one pick fires several refreshes, and an older build
   *  (read before the pick landed) must never be posted after a newer one. */
  private initSeq = 0;
  private latestInit: Promise<void> = Promise.resolve();
  /** Caps chained late re-pushes (a hung gateway must not keep re-rendering the panel). */
  private readonly lateRepush = createLateRepushLimit();

  /** Resolves once the NEWEST init is posted — a superseded build waits on it rather than
   *  returning early, so a caller (`ready`) still posts after an init has landed. */
  private sendInit(initial = false): Promise<void> {
    const seq = ++this.initSeq;
    const run = (async (): Promise<void> => {
      const session = this.session;
      const init = await buildWorkspaceInit(this.ctx, {
        session,
        // Not over a board the panel was pointed at meanwhile.
        onSession: (next) => { if (this.session === session) this.session = next; },
        surface: this.surfaceRequest,
        boardBeside: !!this.host.boardBeside,
        initial,
        // Only the newest init re-pushes: a superseded build's callback would post a duplicate.
        onLate: () => { if (live.has(this) && seq === this.initSeq && this.lateRepush.allow()) void this.sendInit(); },
        // A superseded build says nothing about the newest one.
        onBuilt: (hadLate) => { if (seq === this.initSeq) this.lateRepush.built(hadLate); },
      });
      if (seq !== this.initSeq) return this.latestInit;
      if (live.has(this)) this.post(this.host.frame ? this.host.frame(init) : init);
    })();
    this.latestInit = run;
    return run;
  }

  dispose(): void {
    live.delete(this);
    // The run itself lives in the host and carries on; only this VIEW of it goes.
    this.detachRuns?.();
    this.detachRuns = undefined;
    this.detachPageEngines?.();
    this.detachPageEngines = undefined;
    hooks.modelFiles?.release(this);
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch (error) {
        // Reported, then the rest still dispose.
        logLine(`[workspace] surface dispose: a disposable threw: ${messageOf(error)}`);
      }
    }
  }
}

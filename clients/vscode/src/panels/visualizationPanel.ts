import * as vscode from "vscode";
import { WebviewPanelBase } from "./webviewShared";
import { workspaceCanvasSession, type WorkspaceCanvasSession } from "../workspace/workspaceSession";
import { sessionToEnter } from "../workspace/sessionToEnter";
import { sessionOfPath } from "./canvasPath";
import { WorkspaceSurface } from "../workspace/workspaceSurface";
import type { BrainInbound } from "../workspace/workspaceSurfaceTypes";
import { asVisualizationFrame } from "./visualizationInitFrame";
import { KnowledgeBridge, setPendingKnowledgeFocus } from "../knowledge/knowledgeBridge";
import { KNOWLEDGE_CALL, KNOWLEDGE_EDITOR, KNOWLEDGE_FOCUS, type KnowledgeCall, type KnowledgeFocusFrame } from "../knowledge/knowledgeProtocol";
import { KNOWLEDGE_VIEW_APPLIED, type KnowledgeViewAppliedFrame } from "../knowledge/knowledgeDossierProtocol";
import { viewBroker } from "../knowledge/dossier/viewBroker";
import { KnowledgeEditorFeed } from "./knowledgeEditorFeed";
import { messageOf } from "../shared/messageOf";
import { createAgentWorldLink, type AgentWorldHub } from "../agentWorld/agentWorldHub";
import { releaseLauncherApproval } from "../composerCommands/launcherAgents/launcherApprovalBridge";
import { bindHubApprovals, runKeyOfAsk } from "../agentWorld/askPort";
import { worldPlaceFrameLabels } from "./worldPlaceFrameLabels";
import type { WorldPanelMessage, WorldPanelPart, WorldPanelParts } from "./worldPanelPart";
import { askWorldChat, projectPlaceAction, type ProjectPlaceAction } from "./worldPlaceActions";
import { pickWorldWorkspace } from "./pickWorldWorkspace";
import { projectBoard } from "./worldBoard";
import { openAuditSource } from "../audit/openAuditSource";
import { surfaceError } from "../diagnostics/errorReporter";
import { WORLD_BOARD_REQUEST, WORLD_PLACE_FRAME, hostPlace, isProjectPlace, tabOfPlace, type ProjectPlace, type BoardAction, type WorldPlace } from "./worldPlaceProtocol";
import {
  AGENT_WORLD_CONNECT, AGENT_WORLD_CONNECT_IDS, AGENT_WORLD_GO, AGENT_WORLD_LIBRARY, AGENT_WORLD_OPEN_COMMIT, AGENT_WORLD_PROJECTS,
  AGENT_WORLD_REPLAY_REQUEST, AGENT_WORLD_SELECT_PROJECT, AGENT_WORLD_LIBRARY_ACTIONS, worldGoPlace, type AgentWorldLibraryAction, type AgentWorldProjectsReply,
} from "./agentWorldFrames";
import { connectAgentSourceInEditor } from "../agentWorld/agentWorldConnectHost";
import { commitUrlOnGithub } from "../agentWorld/commitOnGithub";
import { handleWorldRoomMessage } from "../agentWorld/worldRoomHost";

export { EDITOR_FEED_MS } from "./knowledgeEditorFeed";

/** The workspace's projects, as the extension holds them (`extension.ts`): the shell's project switcher reads and selects through it. */
export interface WorldProjectsPort {
  list(): Promise<{ id: number; name: string }[]>;
  current(): number | undefined;
  select(projectId: number): Promise<void>;
  pickWorkspace(): Promise<{ id: number; name: string } | undefined>;
}

/** The shell's library actions the editor has a command for; `share` has none here. */
const LIBRARY_COMMANDS: Partial<Record<AgentWorldLibraryAction, string>> = {
  open: "builderforce.selectProject",
  new: "builderforce.createProject",
};

/** The singleton Agent World, backed by the workspace and the Agent World hub. */
export class VisualizationPanel extends WebviewPanelBase<BrainInbound> {
  /** One reused panel: asking for the visualization twice reveals it, never stacks tabs. */
  private static current: VisualizationPanel | undefined;

  /** The open in flight: the session lookup can be a network round trip, and a second
   *  caller in that window (the auto-open and an early Visualize click) must not get a
   *  second tab. */
  private static opening: Promise<void> | undefined;

  private readonly surface: WorkspaceSurface;
  /** The Knowledge view's host side (PRD 38): its calls never reach the board's surface. */
  private readonly knowledge: KnowledgeBridge;
  private readonly editorFeed: KnowledgeEditorFeed;
  /** The host's Agent World hub, set once at activation (`extension.ts`). */
  private static world: AgentWorldHub | undefined;
  private readonly approvals: ReturnType<typeof bindHubApprovals> | undefined;
  private place: WorldPlace | undefined;
  /** The webview has asked for what it shows, and the tab that was asked for before it did. */
  private replayed = false;
  private askedTab: WorldPlace | undefined;
  private readonly worldLink: ReturnType<typeof createAgentWorldLink>;

  /** Give panels the hub whose events they show. Called at activation, before any panel opens. */
  static useAgentWorld(hub: AgentWorldHub): void {
    VisualizationPanel.world = hub;
  }

  /** The workspace's projects, set once at activation (`extension.ts`). */
  private static projects: WorldProjectsPort | undefined;

  static useProjects(port: WorldProjectsPort): void {
    VisualizationPanel.projects = port;
  }

  /** The parts that answer messages of their own (`registerWorldPlaces.ts`), set once at activation and made with each panel. */
  private static createParts: WorldPanelParts | undefined;
  private readonly parts: WorldPanelPart[];

  static useParts(create: WorldPanelParts): void {
    VisualizationPanel.createParts = create;
  }

  private constructor(ctx: vscode.ExtensionContext, session: WorkspaceCanvasSession) {
    // In the editor area, NOT beside the user's file: the chat now lives in the sidebar,
    // so `Beside` would split whatever code editor is focused. Opened without stealing
    // focus — the person is typing in the chat or reading a file when it appears.
    super(ctx, {
      viewType: "builderforce.visualization",
      title: vscode.l10n.t("Agent World"),
      htmlTitle: vscode.l10n.t("Agent World"),
      show: { viewColumn: vscode.ViewColumn.Active, preserveFocus: true },
    });
    // The board is the SAME session the chat is working in — the canvas must not fork
    // into a second board, or the user would edit one and see the other.
    // It holds no conversation, so it offers no page engines: the host prefers the newest
    // webview's, and this one opens beside the chat — it would load the chat's models.
    this.surface = new WorkspaceSurface(
      ctx,
      { webview: this.webview, owner: this.panel, frame: asVisualizationFrame, offersPageEngines: false },
      session,
      "room",
    );
    // The CAPTURED webview (via `post`): a knowledge review run can finish after the
    // panel closed, and re-reading `panel.webview` then throws "Webview is disposed".
    // `postAwaited`: the graph's parts are sent one post at a time and waited for, so the host never queues a whole graph ahead of the webview.
    this.knowledge = new KnowledgeBridge({ ctx, post: (msg) => this.post(msg), postAwaited: (msg) => this.postAwaited(msg) });
    // The Agent World's event log, replayed then live (`agentWorld.event` frames), both on the webview's `agentWorld.replay` ask.
    const hub = VisualizationPanel.world;
    this.approvals = hub && bindHubApprovals(hub, {
      release: async (decision) => {
        const chatId = runKeyOfAsk(decision.askId);
        if (chatId !== undefined) return this.surface.handle({ type: "run.confirm", chatId, ok: decision.approved });
        if (!await releaseLauncherApproval(decision.askId, decision.approved)) throw new Error(vscode.l10n.t("This approval is no longer available."));
      },
    });
    this.worldLink = createAgentWorldLink({ hub: () => VisualizationPanel.world, post: (frame) => this.post(frame), log: (message) => console.warn(message) });
    this.parts = VisualizationPanel.createParts?.({
      post: (msg) => this.post(msg),
      respond: (id, ok, result, error) => this.respond(id, ok, result, error),
    }) ?? [];
    this.editorFeed = new KnowledgeEditorFeed(() => this.knowledge.loadedRoot(), (frame) => this.post({ type: KNOWLEDGE_EDITOR, ...frame }));
    this.editorFeed.follow(this.panel.visible);
    this.panel.onDidChangeViewState((e) => {
      this.editorFeed.follow(e.webviewPanel.visible);
      for (const part of this.parts) part.setVisible?.(e.webviewPanel.visible);
    }, undefined, this.disposables);
  }

  /**
   * Open (or reveal) the panel on its Knowledge view, focused on `frame.focus` — the
   * `builderforce.openKnowledgeGraph` command (Open in graph chips, `/graph`). The focus
   * waits for the view to take it when the panel is still booting.
   */
  static async openKnowledge(ctx: vscode.ExtensionContext, frame: KnowledgeFocusFrame): Promise<void> {
    setPendingKnowledgeFocus(frame);
    await VisualizationPanel.open(ctx);
    VisualizationPanel.postToCurrent({ type: KNOWLEDGE_FOCUS, ...frame });
  }

  static async openPlace(ctx: vscode.ExtensionContext, place: WorldPlace): Promise<void> {
    await VisualizationPanel.open(ctx);
    VisualizationPanel.current?.showPlace(place);
  }

  /** Insights, of the selected project when there is one. */
  static async openInsights(ctx: vscode.ExtensionContext): Promise<void> {
    await VisualizationPanel.open(ctx);
    await VisualizationPanel.current?.openProjectPlace("health");
  }

  static projectChanged(project: { id: number; name: string } | undefined): void {
    const panel = VisualizationPanel.current;
    const place = panel?.place;
    if (!panel || !place || !("project" in place || place.kind === "health")) return;
    if (project) panel.showPlace({ kind: place.kind, project });
    else if ("project" in place) panel.clearPlace();
  }

  private clearPlace(): void {
    this.place = undefined;
    this.post({ type: WORLD_PLACE_FRAME, place: null, labels: {} });
  }

  private showPlace(place: WorldPlace) {
    // A tab comes in front of the place the World shows, which stays as it is behind it.
    if (tabOfPlace(place)) { if (!this.replayed) this.askedTab = place; }
    else this.place = place;
    this.post({ type: WORLD_PLACE_FRAME, place, labels: worldPlaceFrameLabels(place) });
  }

  /** Posts a frame to the open panel, which stays at the place it shows. */
  static send(msg: unknown): void {
    VisualizationPanel.current?.post(msg);
  }

  /** Posts a frame to the open panel (nothing when none is open): `knowledge.view`. */
  static postToCurrent(msg: unknown): void {
    const panel = VisualizationPanel.current;
    if (panel?.place) panel.clearPlace();
    panel?.post(msg);
  }

  /** Open (or reveal) the visualization panel in the editor area. Rejects when the
   *  board's session could not be resolved, so a caller can try again later. */
  static open(ctx: vscode.ExtensionContext): Promise<void> {
    if (VisualizationPanel.current) {
      VisualizationPanel.current.panel.reveal(undefined, true);
      return Promise.resolve();
    }
    VisualizationPanel.opening ??= workspaceCanvasSession(ctx)
      .then((session) => {
        VisualizationPanel.current ??= new VisualizationPanel(ctx, session);
      })
      .finally(() => {
        VisualizationPanel.opening = undefined;
      });
    return VisualizationPanel.opening;
  }

  /**
   * An address of the canvas followed from inside the World: a session is entered here, and the whole canvas is the World's own list of
   * sessions. False for every other address, which goes the way all of them do (`navigateFromCanvas`).
   */
  private async goInWorld(path: string, onDevice: boolean): Promise<boolean> {
    const sessionId = sessionOfPath(path);
    if (sessionId) {
      const session = await sessionToEnter(this.ctx, sessionId, onDevice);
      if (!session) return true;
      // A session opened as a record is left: the World is in this one now.
      if (this.place?.kind === "work" && this.place.record.kind === "session") this.clearPlace();
      this.surface.switchTo("room", session);
      return true;
    }
    if (!/^\/create\/?$/.test(path)) return false;
    this.showPlace({ kind: "sessions" });
    return true;
  }

  protected async onMessage(msg: BrainInbound): Promise<void> {
    // The view applied a ViewSpec: the ask that sent it (`visualizer.view`) is answered.
    if (msg.type === KNOWLEDGE_VIEW_APPLIED) return viewBroker.applied(msg as unknown as KnowledgeViewAppliedFrame);
    // The Agent World hook mounted: send it the hub's whole log, then the live frames (attached right after, so nothing is missed or reordered).
    if ((msg.type as string) === AGENT_WORLD_REPLAY_REQUEST) {
      this.worldLink.replay();
      this.replayed = true;
      if (this.place) this.showPlace(this.place);
      if (this.askedTab) this.showPlace(this.askedTab);
      this.askedTab = undefined;
      return;
    }
    try {
      if (await this.onShellMessage(msg as unknown as WorldPanelMessage)) return;
      for (const part of this.parts) if (await part.handle(msg as unknown as WorldPanelMessage)) return;
      if (msg.type === "canvas.navigate" && typeof msg.path === "string" && await this.goInWorld(msg.path, msg.onDevice === true)) return;
    } catch (error) {
      surfaceError(error, "webview:agentWorld", vscode.l10n.t("The Agent World could not complete that action."));
      return;
    }
    if (msg.type === "audit.source" && this.place?.kind === "audit") return openAuditSource(msg.location, msg.commit);
    if (msg.type === "agentWorld.ask" && typeof msg.text === "string") {
      return askWorldChat(this.ctx, { text: msg.text, send: msg.send === true, ...(typeof msg.canvasOf === "string" ? { sessionId: msg.canvasOf } : {}) });
    }
    // An object's own canvas, asked for from inside the World. The API decides whether this person may open that session.
    if (msg.type === "agentWorld.openRecord" && typeof msg.canvasOf === "string") {
      await vscode.commands.executeCommand("builderforce.openCreationSessionItem",
        { id: msg.canvasOf, ...(typeof msg.focusId === "string" ? { focusId: msg.focusId } : {}) });
      return;
    }
    if (msg.type === "agentWorld.openRecord" && this.place?.kind === "work") {
      const { record } = this.place;
      if (record.kind === "task") await vscode.commands.executeCommand("builderforce.startTaskSession", { kind: "task", task: record.task });
      if (record.kind === "chat") await vscode.commands.executeCommand("builderforce.openSession", record.id, record.chat);
      if (record.kind === "session") await vscode.commands.executeCommand("builderforce.openCreationSessionItem", record);
      if (record.kind === "local" && record.node.kind === "ticket") await vscode.commands.executeCommand("builderforce.localWork.openChat", record.node);
      return;
    }
    if (msg.type === WORLD_PLACE_FRAME) {
      const own = hostPlace(msg.kind);
      if (own) this.showPlace(own);
      else if (isProjectPlace(msg.kind)) await this.openProjectPlace(msg.kind);
      return;
    }
    if (msg.type === WORLD_BOARD_REQUEST) {
      try {
        if (this.place?.kind !== "board" || this.place.project.id !== msg.projectId) throw new Error(vscode.l10n.t("No project is selected."));
        const board = this.place;
        this.respond(msg.id, true, await projectBoard(this.ctx, board.project.id, { ...(msg as BoardAction), stillOpen: () => this.place === board }));
      } catch (error) { this.respond(msg.id, false, undefined, messageOf(error)); }
      return;
    }
    if (this.place && "project" in this.place && ((msg.type === "p360.action" && this.place.kind === "health") ||
        (msg.type === "page.action" && this.place.kind !== "health" && this.place.kind !== "board")) && msg.action && typeof msg.action === "object") {
      const action = msg.action as ProjectPlaceAction;
      if (action.kind === "board" || action.kind === "open-360") this.showPlace({ kind: action.kind === "board" ? "board" : "health", project: this.place.project });
      else await projectPlaceAction(this.ctx, this.place.project.id, action);
      return;
    }
    if (msg.type === "run.confirm" && msg.worldAsk !== undefined) {
      try {
        if (!this.approvals || typeof msg.worldAsk !== "string" || typeof msg.ok !== "boolean" || typeof msg.openedSeq !== "number") {
          throw new Error(vscode.l10n.t("This approval is no longer available."));
        }
        await this.approvals.answer({ askId: msg.worldAsk, approved: msg.ok, ...(typeof msg.answer === "string" ? { answer: msg.answer } : {}) }, msg.openedSeq);
        this.respond(msg.id, true);
      } catch (error) {
        this.respond(msg.id, false, undefined, messageOf(error));
      }
      return;
    }
    if (msg.type !== KNOWLEDGE_CALL) return this.surface.handle(msg);
    const { type: _type, id, ...call } = msg as unknown as KnowledgeCall & { type: string; id?: string };
    try {
      this.respond(id, true, await this.knowledge.handle(call as KnowledgeCall));
    } catch (error) {
      this.respond(id, false, undefined, messageOf(error));
    }
  }

  /** The selected project's board or health: in this panel when it shows a project, else through the command that picks one. */
  private async openProjectPlace(kind: ProjectPlace): Promise<void> {
    if (this.place && "project" in this.place) this.showPlace({ kind, project: this.place.project });
    // Today's spend and the audits need no project: the place opens without one, and asks for it there.
    else if (kind === "health" && VisualizationPanel.projects?.current() === undefined) this.showPlace({ kind });
    else if (kind === "board" || kind === "health") {
      await vscode.commands.executeCommand(kind === "board" ? "builderforce.openBoard" : "builderforce.openProject360");
    } else await vscode.commands.executeCommand("builderforce.openPage", kind);
  }

  /** The projects the switcher may show, ids as the shell's strings. */
  private async worldProjects(): Promise<AgentWorldProjectsReply["projects"]> {
    const port = VisualizationPanel.projects;
    if (!port) return [];
    const current = port.current();
    return (await port.list()).map(({ id, name }) => ({ id: String(id), title: name, current: id === current }));
  }

  /**
   * The Agent World shell's own messages (`agentWorldFrames.ts`): projects, library, connect and "go". Every field is checked
   * here and every action is the host's own (an allow-listed command), never a path, URL or command named by the webview.
   * True when the message was one of them.
   */
  private async onShellMessage(msg: { type: string } & Record<string, unknown>): Promise<boolean> {
    switch (msg.type) {
      case AGENT_WORLD_PROJECTS:
        if (typeof msg.id !== "string") return true;
        try {
          this.respond(msg.id, true, { projects: await this.worldProjects() } satisfies AgentWorldProjectsReply);
        } catch {
          this.respond(msg.id, false, undefined, vscode.l10n.t("Could not list projects."));
        }
        return true;
      case AGENT_WORLD_SELECT_PROJECT: {
        const port = VisualizationPanel.projects;
        if (!port || typeof msg.id !== "string") return true;
        const project = (await port.list()).find(({ id }) => String(id) === msg.id);
        if (!project) {
          void vscode.window.showWarningMessage(vscode.l10n.t("That project is not in this workspace."));
          return true;
        }
        await port.select(project.id);
        return true;
      }
      case AGENT_WORLD_LIBRARY: {
        const action = typeof msg.action === "string" && AGENT_WORLD_LIBRARY_ACTIONS.find(known => known === msg.action);
        if (!action) return true;
        if (action === "workspace") {
          const port = VisualizationPanel.projects;
          if (port) await pickWorldWorkspace(this.place, port, (place) => {
            if (VisualizationPanel.current === this && !this.place) this.showPlace(place);
          });
          return true;
        }
        const command = LIBRARY_COMMANDS[action];
        if (command) await vscode.commands.executeCommand(command);
        else void vscode.window.showInformationMessage(vscode.l10n.t("Sharing is not available here. Share from the BuilderForce web app."));
        return true;
      }
      case AGENT_WORLD_CONNECT: {
        const id = typeof msg.id === "string" && AGENT_WORLD_CONNECT_IDS.find((known) => known === msg.id);
        // Refused in an untrusted workspace, confirmed (modal) before any file is written.
        if (id) await connectAgentSourceInEditor(this.ctx, id);
        return true;
      }
      case AGENT_WORLD_GO: {
        const place = worldGoPlace(msg.target);
        if (place) await this.openProjectPlace(place);
        return true;
      }
      case AGENT_WORLD_OPEN_COMMIT: {
        const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? "";
        // gitContext initializes its change emitter on import, and the panel only needs it here.
        const { detectGitContext } = await import("../git/gitContext");
        const url = commitUrlOnGithub(await detectGitContext(folder), msg.sha);
        if (!url) {
          void vscode.window.showInformationMessage(vscode.l10n.t("This commit has no GitHub page for this workspace."));
        } else if (!(await vscode.env.openExternal(vscode.Uri.parse(url)))) {
          throw new Error(vscode.l10n.t("VS Code could not open the GitHub commit page."));
        }
        return true;
      }
      default:
        // What the editor adds to the session's office: its dialogs, and the office an earlier version kept in the folder.
        return handleWorldRoomMessage(this.ctx.globalState, msg, (id, ok, data, error) => this.respond(id, ok, data, error));
    }
  }

  protected onDispose(): void {
    this.editorFeed.dispose();
    for (const part of this.parts) part.dispose?.();
    this.approvals?.dispose();
    this.worldLink.dispose();
    this.surface.dispose();
    this.knowledge.dispose();
    if (VisualizationPanel.current === this) VisualizationPanel.current = undefined;
  }
}

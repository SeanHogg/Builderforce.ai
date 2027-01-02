import type * as vscode from "vscode";
import type { ChatInputAttachment, SteerTurn } from "@seanhogg/builderforce-brain-embedded";
import type { BrainRunHost, WebviewRunStart } from "../brain/brainRunHost";
import type { ModelFileServer } from "../hostBfi/modelFileServer";
import type { WebviewInbound, WebviewOwner } from "../panels/webviewHostBridge";
import type { LocalAgentRuns } from "../agents/localAgentWebviewRun";
import type { Opening } from "./openedAt";

/** Inbound messages unique to the workspace surface (the shared cases live in the bridge). */
export interface BrainInbound extends WebviewInbound {
  /** For `agentWorld.openRecord`: the session whose canvas to open. Absent ⇒ the record the World shows. For `agentWorld.ask`: the session asked in. */
  canvasOf?: string;
  /** For `agentWorld.ask`: send `text` as the chat's message, not only leave it in the composer. */
  send?: boolean;
  /** For `agentWorld.ask`: the agent `text` names (`{ ref, kind }`), checked where it is used. */
  agent?: unknown;
  /** With `canvasOf`: the object to select on that canvas. */
  focusId?: string;
  /** With `canvasOf`, and for `canvas.navigate` to a session: open the session's conversation too. */
  chat?: boolean;
  /** For `session.gone`: the session that was deleted. */
  sessionId?: string;
  name?: string;
  text?: string;
  prompt?: string;
  args?: Record<string, unknown>;
  /** For `open.artifact`: the linked work item to reveal (kind = ChatTicketService
   *  ticket kind; ref = task id as text or a UUID; projectId scopes the board). */
  kind?: string;
  ref?: string;
  projectId?: number;
  /** For `agentFlow.set`: the Agent Flow policy to save (normalized by the writer). */
  policy?: unknown;
  /** For `run.start`: the serializable half of the run request (see `brainRunHost.ts`). */
  run?: WebviewRunStart;
  /** For `run.acknowledgeInterrupted`: the interrupted run acknowledged. */
  runId?: string;
  /** For `run.confirm`: the human's answer to the paused tool call. */
  ok?: boolean;
  /** For `run.pause`: hold the run at its next step boundary (true) or let it go on (false). */
  paused?: boolean;
  location?: { path?: string; startLine?: number };
  commit?: string;
  worldAsk?: string;
  openedSeq?: number;
  answer?: string;
  /** For `run.steer`: image attachments the message was sent with, riding along as
   *  vision parts of the steered turn (a mid-run message keeps its images). */
  attachments?: ChatInputAttachment[];
  /** For `run.steer`: SEVERAL turns said to the chat's run together (each with the key that makes a repeat harmless). */
  turns?: SteerTurn[];
  /** For `run.autoApprove`: the panel's Auto-mode switch (with `chatId`, the chat it
   *  was flipped in — it applies to that conversation's run and no other). */
  on?: boolean;
  /** For `session.meta`: the chat this surface is showing (id + current title), so a
   *  per-session tab can name itself and bind to the chat it was opened for. */
  chatId?: number;
  title?: string;
  /** For `session.draft`: what became of the panel's local draft (`bridgeProtocol.ts`). */
  step?: "held" | "bound" | "saved" | "left" | "new";
  /** With the steps `saved` and `left`: the saved session to show. */
  savedId?: string;
  /** For `composer.input`: the id the webview minted for the command's reply row (with `chatId`). */
  jobId?: string;
  /** For `open.web`: a path on the web app to open in the browser (the host owns the
   *  web base URL), e.g. the pricing or billing page behind an upgrade click. */
  path?: string;
  /** For `canvas.navigate`: the session it names is a draft this device has. */
  onDevice?: boolean;
  /** For `changes.open` and `changes.openDiff`: the ABSOLUTE path of the uncommitted file whose diff to
   *  open. The webview only echoes back a path the host itself sent it. */
  changePath?: string;
  /** For `changes.open`: that file's git status, so an untracked file opens as a
   *  file rather than as a diff against nothing. */
  changeStatus?: string;
  /** `canvas.capture` — which editor capture to perform. */
  action?: string;
  /** `canvas.openFile` — where in the revealed file to put the selection. */
  range?: { startLine: number; startColumn: number; endLine: number; endColumn: number };
  /** `canvas.i18nError` / `canvas.error` — what went wrong. */
  message?: string;
  /** `canvas.error` — where it went wrong, for the report. */
  stack?: string;
  componentStack?: string;
  /** For `model.set`: the composer's model choice — 'auto' (gateway routes),
   *  'byo_pool' (the tenant's connected accounts in priority order), or 'model'
   *  with `model` set to the id to pin. */
  mode?: string;
  model?: string;
  /** For `llm.fetch`: the request the host performs against a local model runtime on
   *  the webview's behalf. `url` is fenced to the configured on-device endpoints. */
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  /** For `connections.testLocally`: the connected-account provider to test from this machine. */
  provider?: string;
  body?: string | null;
}

/** A work item to auto-link to the chat the intent opens, so the conversation is
 *  tied to (and has context on) the item that spawned it. `kind` is a
 *  ChatTicketService ticket kind (task | epic | gap | objective | initiative |
 *  portfolio | roadmap | spec | retro | poker); `ref` is the item id (task id as text,
 *  else a UUID). */
export interface IntentTicket {
  kind: string;
  ref: string;
  title?: string;
  projectId?: number;
}

/** A host-driven request to a workspace surface (mirror of the webview type). */
export interface BrainIntent {
  kind: "new" | "focus" | "task" | "seed";
  chatId?: number;
  /** For 'seed': a prompt pre-filled into a fresh chat (editor entry points). */
  text?: string;
  /** For 'seed': submit the text as the first message instead of only pre-filling it. */
  send?: boolean;
  /** For 'seed': the agent the text names, who joins the chat to answer it. */
  agent?: { ref: string; kind: string };
  task?: { id: number; key?: string; title: string; taskType?: "task" | "epic" | "gap"; projectId?: number; dispatched?: boolean };
  /** Auto-link this work item to the chat once it's created (task/roadmap/etc.). For
   *  a 'seed' intent this also forces the chat to be created eagerly so the link
   *  lands (an editor-entry 'seed' with no ticket stays lazy). */
  ticket?: IntentTicket;
}

/** Host callbacks so every workspace surface can keep the sidebar trees live. */
export interface WorkspaceSurfaceHooks {
  /** A chat was created / renamed / had activity — refresh the Sessions sidebar. */
  onChatsChanged?: () => void;
  /** A platform (catalog) write happened in the chat — refresh Project & Tasks. */
  onPlatformWrite?: (toolName: string) => void;
  /**
   * The host that EXECUTES the surface's runs. The agent loop lives in the extension
   * host (see `brainRunHost.ts`), so closing or switching away from a surface never
   * ends a run; surfaces start runs, watch them, and re-attach when reopened.
   */
  runHost?: BrainRunHost;
  /** The turns the composer routed to a local ACP agent (Claude Code, Codex, ...): they run in the same run store and show in the same panel. */
  localAgentRuns?: LocalAgentRuns;
  /**
   * A project was picked on the canvas (null = all projects). The sidebar owns the
   * selection, so the surface hands the pick to the host's ONE selection path rather
   * than keeping a second copy; the change returns to every surface through `init`.
   */
  onSelectProject?: (projectId: number | null) => void;
  /** The host's model file cache, which the webview's `bfi` model store is a view of. */
  modelFiles?: ModelFileServer;
  /** Only a false reply permits the webview to prepare its own GPU worker. */
  prewarmModel?: () => Promise<boolean>;
  /** Open a board in the editor (a canvas link followed from any surface). `opening`: what the link, and the way it was followed, ask of it. */
  openBoard?: (sessionId: string, onDevice: boolean, opening: Opening) => Promise<void>;
  /** Show all the person's sessions, in the World. */
  openSessions?: () => Promise<void>;
}

/**
 * What the surface's message-handler groups (`workspace*Handlers.ts`) need: the extension context, the wired
 * hooks and the surface's reply to the webview request. A group handles its own message types and answers
 * `false` for every other, so the surface's `handle` stays a router and not a god switch.
 */
export interface SurfaceHandlerEnv {
  readonly ctx: vscode.ExtensionContext;
  readonly hooks: WorkspaceSurfaceHooks;
  respond(id: string | undefined, ok: boolean, result?: unknown, error?: string): void;
  /** Fire-and-forget post to the webview. */
  post(msg: unknown): void;
}

/** What a surface needs from whatever VS Code object hosts its webview. */
export interface WorkspaceSurfaceHost {
  readonly webview: vscode.Webview;
  /** The panel or view — the object that knows when the webview is disposed. */
  readonly owner: WebviewOwner;
  /** This host holds only the conversation; the board and the run's changes open in the
   *  visualization panel beside it (the sidebar chat view, which has no room for both). */
  readonly boardBeside?: boolean;
  /** Re-address the workspace init frame for this host (the visualization panel routes
   *  the webview to its own screen). Omitted ⇒ the frame is sent as built. */
  readonly frame?: (init: Record<string, unknown>) => Record<string, unknown>;
  /** Whether this webview offers its page engines (WebGPU `bfi`, WebLLM) to the host's
   *  model routes. Default true. The host prefers the NEWEST offer, so a panel that
   *  holds no conversation must opt out or it takes over the chat's model turns. */
  readonly offersPageEngines?: boolean;
  /** The webview reported the chat it is showing (a tab names itself after it). */
  onSessionMeta?(chatId: number | undefined, title: string | undefined): void;
}

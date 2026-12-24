/**
 * The webview↔host message vocabulary — ONE declaration, both sides.
 *
 * ── THE PROBLEM THIS SOLVES ─────────────────────────────────────────────────
 * The bridge was stringly typed end to end: `post(type: string, …)` accepted any
 * string, and every host dispatched on `switch (msg.type)` with a `default` that
 * did nothing. So a message name that existed on ONE side only — a typo, a rename
 * that missed a call site, a case added to the wrong panel's switch — compiled,
 * shipped, and was a permanent silent no-op. Nothing anywhere could observe the
 * difference between "the host ignored this" and "the host has never heard of it".
 *
 * Naming every message in one union turns that class of bug into a compile error:
 * the sender cannot invent a name, and {@link assertHandled} lets a host prove at
 * compile time that its switch is exhaustive over the slice it owns.
 *
 * ── WHY NOT A PACKAGE ───────────────────────────────────────────────────────
 * The host (`src/`) and the webview (`webview/src/`) are one project tree, and the
 * webview already imports host modules directly (`../../src/gitChangeModel`, `../../src/editorContext`). A separate workspace package would buy nothing and
 * cost a tsconfig path, a vite alias, an esbuild external and a `sourcePackages`
 * entry — four more places for the wiring to be incomplete, which is the failure
 * mode `check-source-package-graph` exists for.
 *
 * ── THE SLICES ──────────────────────────────────────────────────────────────
 * Messages are grouped by WHICH HOST answers them, because that is the boundary
 * that actually matters: a name in the wrong group is a message sent to a surface
 * that will never handle it.
 */

import type { BrainPersistenceAdapter } from '@seanhogg/builderforce-brain-embedded';
import type { ComposerJobReply } from '@seanhogg/builderforce-brain-embedded/composerCommands';
import {
  AGENT_WORLD_CONNECT, AGENT_WORLD_GO, AGENT_WORLD_LIBRARY, AGENT_WORLD_OPEN_COMMIT, AGENT_WORLD_PROJECTS, AGENT_WORLD_REPLAY_REQUEST,
  AGENT_WORLD_ROOM_MESSAGES, AGENT_WORLD_SELECT_PROJECT,
} from './agentWorldFrames';

/** Answered by every surface — see `webviewHostBridge.handleSharedHostMessage`. */
export const SHARED_HOST_MESSAGES = [
  /** Re-mint the tenant JWT (the webview cannot reach secret storage). */
  'token.refresh',
  /** Run a host-local Brain persistence method (request/response). */
  'local.persistence',
  /** Answers once the store's state is in memory (`readWhenLoaded`): the history shows Loading until then. Request/response. */
  'local.historyReady',
  /**
   * The host's LOCAL ticket store (G05 `localWorkRepository`) — the `#` typeahead's
   * offline fallback. Returns the live (not tombstoned) local tickets as
   * `{ id, title, status }`, so a `#`-tag works when the platform is denied and the
   * chat has no server id to read links from. Request/response.
   */
  'local.tickets',
  /**
   * The chat rail's LOCAL copy (G21, `src/chatRail/`). Request/response with a typed body
   * (`ChatRailRequest` in `chatRail/railProtocol.ts`): `read` answers from the local store only,
   * `refresh` reads the platform when allowed and ingests it, `link` / `unlink` write local
   * `chat-ticket-link` records. The host also PUSHES a `local.chatRail` frame
   * (`ChatRailFrame`) to a webview that read a chat, whenever a commit touches that rail.
   */
  'local.chatRail',
  /** Run the sign-in command (the webview cannot execute commands). */
  'signin',
  'signout',
  'addApiKey',
  'kimiLogin',
  /** Act as another workspace (`tenantId`): the parked-workspace notice's "Use workspace #N". Runs
   *  the extension's one workspace switch (`builderforce.useWorkspace`). Fire-and-forget. */
  'workspace.use',
  /** A non-2xx API answer the webview received, for the output channel — see
   *  `webview/src/diagnostics/apiFailureRelay.ts`. Fire-and-forget. */
  'api.failure',
  /** Choose where models run (`mode`: hybrid · local-only · specific) — the `/` menu's
   *  control and the first-run question. Applied by the host, back in `init`. */
  'setInferenceMode',
  /** Open the model picker's on-device list (the `no_local_model` banner's remedy). */
  'downloadLocalModel',
  /** Download ONE named model (`ref`) through the host provisioner - the `adapter_base_missing` /
   *  `model_not_downloaded` banner's "Download {model}". Fire-and-forget; progress is the editor's own. */
  'downloadModel',
  /** Open "Manage Model Provider Connections" (BYO keys) — the signed-out banner's
   *  "Connect a provider" remedy. Fire-and-forget. */
  'connectProvider',
  /** Run the connect/sign-in for the account provider a failed turn named (`provider`) - the
   *  `provider_sign_in` banner's "Sign in to {label}". Fire-and-forget; the person resends. */
  'providerSignIn',
  /** Run a PreFetch answer chip's command (`command`, `args`; e.g. Open in graph) — one of
   *  the extension's own commands only. Fire-and-forget. */
  'prefetch.chip',
  /** Something in the webview threw — a render (`RootBoundary`), an uncaught error or an
   *  unhandled rejection (`uncaughtErrorRelay.ts`). `source`, `message`, `stack`,
   *  `componentStack`; written to the output channel. Fire-and-forget. */
  'webview.error',
  /** Re-render this webview's document from scratch (the root fallback's "Reload panel"). */
  'webview.reload',
  /** Put `text` on the system clipboard (the root fallback's "Copy details"). Fire-and-forget. */
  'webview.copy',
] as const;

/**
 * The Brain persistence methods a `local.persistence` request may name — ONE list for
 * the webview proxy (`webview/src/bridge/hostPersistence.ts`) and the host dispatcher
 * (`webviewHostBridge.ts`). Every name here is a member of `BrainPersistenceAdapter`
 * (the compile check below), and the host serves it from the SAME adapter the web runs
 * on (`createLocalBrainPersistence`). The 2026.10.57 panel opened on
 * `s[i.method] is not a function`: this list named `listChats` while the host's
 * object was a write-only twin that had no such method.
 */
export const LOCAL_PERSISTENCE_METHODS = [
  'listChats',
  'getChat',
  'createChat',
  'updateChat',
  'deleteChat',
  'archiveChat',
  'summarizeChat',
  'getMessages',
  'bindChat',
  'sendMessages',
  'setMessageFeedback',
  'upload',
] as const satisfies readonly (keyof BrainPersistenceAdapter)[];

export type LocalPersistenceMethod = (typeof LOCAL_PERSISTENCE_METHODS)[number];

export function isLocalPersistenceMethod(method: unknown): method is LocalPersistenceMethod {
  return typeof method === 'string' && (LOCAL_PERSISTENCE_METHODS as readonly string[]).includes(method);
}

/** The Brain panel: the run loop, the tool bridge and the editor's own state. */
export const BRAIN_HOST_MESSAGES = [
  'ready',
  'run.start',
  'run.stop',
  /** Pause (`paused: true`) or resume (`false`) a run at its next step boundary: `{ chatId, paused }`, routed like Stop. */
  'run.pause',
  'run.confirm',
  /** Steer a RUNNING run (the chat's own, or a sub-agent by its run key) with the person's words now. */
  'run.steer',
  'run.autoApprove',
  'run.clearError',
  /** The panel's copy of a run fell out of step; the host resends it whole. */
  'run.resync',
  /** Acknowledge one interrupted run of the run list: dismissed, or resumed by the webview through the composer (`runId`; `interruptedRunsView.ts`). Idempotent. */
  'run.acknowledgeInterrupted',
  /** A run's stored deltas (PRD 41 §C14) — request `{ runId }` or `{ chatId }` → `Array<{ chatId, runId, repo, root, delta }>`,
   *  the `run-delta/card` payloads, oldest first (empty when none), plus the `pending` / `failed` card of a run still being
   *  measured this session. A reopened chat shows its cards again from it. */
  'run-delta/get',
  /** Open a file a stored run delta names (PRD 41 §C11) — `{ runId, path }`, path repo-relative; answers `true`, or an
   *  error when refused. The HOST resolves the path under that run's repository root, and only for a path its delta names
   *  (`runDelta/openCode.ts`); the webview never sends an absolute path. */
  'run-delta/open',
  /** Release a run held at its finalize gate (PRD 41 §12.5) — `{ runId }`; answers `true`, or the error
   *  `run_delta_release_refused` for a run that is not held there. The host writes it `completed` with an audited waiver
   *  and re-posts its cards `released: true`. Never touches auto-approve. */
  'run-delta/release',
  /** A repository's run delta history (PRD 41 §C11.3) — `{ repo, limit? }` (repo as the card names it) → `RunDeltaSummary[]`,
   *  newest first (empty when none). The run delta panel's history and trend read it. */
  'run-delta/history',
  /** A run delta card rendered a prediction (PRD 41 §D11, §4 `prediction.shown`) — `{ prediction }` (an `ok` `Prediction`);
   *  answers whether it was counted. Sent once per prediction per card render; the host emits the product event. */
  'run-delta/prediction-shown',
  'run-delta/card-opened',
  'run-delta/resolve',
  'llm.fetch',
  'llm.abort',
  'model.set',
  'session.meta',
  'settings',
  'context.pick',
  /** PRD 51 D3: the person's failover preference — `failover.get` → `FailoverSettings`; `failover.set` `{ autoSelectOnFailover, failoverModels }` → the saved value. */
  'failover.get',
  'failover.set',
  /** PRD 51 D1: the ONE per-user "Show execution steps" choice, on the account's Brain preferences - `executionSteps.get` → `{ showExecutionSteps?: boolean }`
   *  (absent = never chosen); `executionSteps.set` `{ showExecutionSteps }` → the saved `{ showExecutionSteps }`. Only the changed key is saved. */
  'executionSteps.get',
  'executionSteps.set',
  /** The panel's attachments through the host (`attachmentIngress.ts`): store a text,
   *  upload a binary to the account, sign a large picture, inline a turn's texts. */
  'attachment.ingress',
  /** Save an attachment's ORIGINAL from its preview (`attachmentDownload.ts`): request
   *  `{ name, mime?, url? | data? }` — an account URL the host fetches with its credential,
   *  a `data:` URL, or the bytes (base64) of a webview `blob:` — → `{ saved: boolean }`
   *  after the save dialog (false: cancelled), or the person's sentence as the error. */
  'attachment.download',
  'copy',
  'diagnose',
  /** Open (or reveal) the visualization panel — the board and the run's changes — beside the chat. */
  'visualization.open',
  'chats.changed',
  /** Ask the host's modal to confirm deleting a chat from the history list (request → boolean;
   *  refused while its run is live). The webview then deletes through its own store. */
  'chat.confirmDelete',
  'open.web',
  /** Open a provider's sign-in page (Connected accounts → Reconnect) in the browser. */
  'open.external',
  /** Connected accounts → Test, for an account the editor calls itself (Kimi Code): request
   *  `{ provider }` → `ProviderTestResult` from a probe run on this machine, or `null` for a
   *  provider the editor does not call itself (the webview then runs the gateway's Test). */
  'connections.testLocally',
  'open.artifact',
  'changes.open',
  'changes.diff',
  'changes.review',
  /** The working tree's unified diff (request → string) — the Visualization panel's before/after rows. */
  'changes.diff',
  'fetchLimbic',
  /** A composer line that may be a `/` command (PRD 31 §W11) — request `{ text, chatId?, jobId? }` → `ComposerInputResult`
   *  (brain-embedded `composerCommands/reply.ts`): not a command (send it, perhaps unescaped), or an acknowledged job whose reply the HOST
   *  records in chat `chatId` and pushes as a `composer.reply` frame. Never reaches a model. */
  'composer.input',
  /** The composer's "Manage local agents…": open the Settings editor at `builderforce.agents.acp`, where the person registers or overrides an agent. */
  'localAgents.manage',
  /** Re-detect the local agents (one was installed since the last look); the host re-pushes `init` with the new `localAgents`. */
  'localAgents.refresh',
  /** The composer's Agents menu changed the Agent Flow policy: `{ policy }` is written to `builderforce.agentFlow`; the configuration change re-pushes `init` with the saved `agentFlow`. */
  'agentFlow.set',
] as const;

/**
 * The page-engine bridge's replies (`pageEngineBridgeProtocol.ts`): the webview answers
 * the host's probe and chat requests against the engines it runs on WebGPU. Answered by
 * the Brain panel, which hands them to `hostPageEngines.receive`.
 */
export const PAGE_ENGINE_HOST_MESSAGES = [
  'pageEngine.probed',
  'pageEngine.chunk',
  'pageEngine.end',
  'pageEngine.error',
  'pageEngine.alive',
] as const;

/**
 * The model-file frames (`pageEngineBridgeProtocol.ts`): the webview's `bfi` model store
 * is a view of the extension host's file cache — the ONE copy of a model in the editor.
 */
export const MODEL_FILE_HOST_MESSAGES = [
  'modelFile.status',
  'modelFile.open',
  'modelFile.read',
  'modelFile.remove',
  'modelFile.download',
  'modelFile.support',
  'modelFile.close',
  'modelFile.cancel',
] as const;

/** Project 360 and the project pages. */
export const PROJECT_HOST_MESSAGES = ['p360.action', 'page.action', 'agentWorld.openRecord', 'agentWorld.board', 'agentWorld.place'] as const;

/** The Evermind sidebar view — the host owns these because only it has a filesystem. */
export const EVERMIND_HOST_MESSAGES = [
  'evermind.pickMemory',
  'evermind.compactMemory',
  'evermind.copyText',
] as const;

/**
 * The Model Studio panel (`panels/modelStudioPanel.ts`, OWN-G008): the Teach recordings as dataset
 * rows (request → `DatasetRow[]`), and a save of what the Studio downloads (request `{ filename, base64 }`
 * → `{ saved }`) — a webview cannot write a file. A large artifact is saved STREAMED instead:
 * `saveFileOpen { filename }` → `{ sessionId }` (or `{ saved: false }` when cancelled), then
 * `saveFileChunk { sessionId, base64 }` per chunk, then `saveFileClose { sessionId, abort? }` → `{ saved }`.
 * A multi-file export picks ONE folder: `saveFolderOpen` → `{ folderId }` (or `{ cancelled: true }`),
 * then `saveFolderFile { folderId, path }` → `{ sessionId }` per file (streamed as above), and on a
 * failure `saveFolderDiscard { folderId }` removes what the export created; once the last file
 * committed, `saveFolderClose { folderId }` marks the export complete (the panel closing keeps it).
 */
export const MODEL_STUDIO_HOST_MESSAGES = [
  'modelStudio.teachRows',
  'modelStudio.saveFile',
  'modelStudio.saveFileOpen',
  'modelStudio.saveFileChunk',
  'modelStudio.saveFileClose',
  'modelStudio.saveFolderOpen',
  'modelStudio.saveFolderFile',
  'modelStudio.saveFolderDiscard',
  'modelStudio.saveFolderClose',
] as const;

/**
 * The Skills sidebar view (`experience/skillsView.ts`). Its page also sends `ready`, `run.start`
 * and `run.stop`, which the Brain slice already names; this slice holds the rest. `skills.mounted`
 * is the screen's own "I am listening": the host's `state` frame is only sent after it.
 */
export const SKILLS_HOST_MESSAGES = [
  'skills.mounted',
  'enable',
  'phone.set',
  'program.pick',
  'record.start',
  'record.stop',
  'review.compile',
  'review.discard',
  'approval.answer',
  'skill.schedule',
  'skill.delete',
] as const;

/** Open a World audit finding at its source location. */
export const AUDIT_HOST_MESSAGES = ['audit.source'] as const;

/** The canvas surface of the workspace panel. */
export const CANVAS_HOST_MESSAGES = [
  'canvas.capture',
  'canvas.navigate',
  'canvas.openFile',
  'canvas.i18nError',
  // The board threw and the panel fell back to the conversation. Reported to the HOST
  // because a webview's console is not somewhere anyone looks, which is how a board
  // that fails to draw becomes a bug report reading only "it doesn't load".
  'canvas.error',
  // A project picked on the canvas (`projectId`, or null for all projects). The editor
  // owns the selection, so the pick is applied by the host and comes back in `init`.
  'project.select',
  // The canvas Environments panel's launcher runs (`composerCommands/launcherEnvironments.ts`): `environments.sync`
  // asks for the current `environments.frame`; `environments.command` (request) restarts / stops / starts a service or stops a whole environment.
  'environments.sync',
  'environments.command',
  // A notebook cell (`{ source, frame, timeoutMs }`, request/response): the webview cannot start the
  // web's kernel Worker, so the host runs the same program (`notebook/hostNotebookKernel.ts`, UX-G019).
  'notebook.run',
] as const;

/**
 * The Visualization panel's Knowledge view (`knowledge/knowledgeProtocol.ts`): one typed call, and the confirmation of a ViewSpec it applied (`knowledgeDossierProtocol.ts`).
 */
export const KNOWLEDGE_HOST_MESSAGES = ['knowledge.call', 'knowledge.viewApplied'] as const;

/**
 * The Agent World protocol's own webview → host messages. `agentWorld.replay`: the Agent World hook (`useAgentWorld`) asks, on mount,
 * for the hub's whole event log (answered with `agentWorld.event` frames). The shell's project switcher, library, connect and
 * "go" actions follow (`agentWorldFrames.ts`); each is validated and allow-listed by the host.
 */
export const AGENT_WORLD_HOST_MESSAGES = [
  AGENT_WORLD_REPLAY_REQUEST,
  AGENT_WORLD_OPEN_COMMIT,
  AGENT_WORLD_PROJECTS,
  AGENT_WORLD_SELECT_PROJECT,
  AGENT_WORLD_LIBRARY,
  AGENT_WORLD_CONNECT,
  AGENT_WORLD_GO,
] as const;

/** Every message the webview may send to a host. */
export const HOST_MESSAGES = [
  ...SHARED_HOST_MESSAGES,
  ...BRAIN_HOST_MESSAGES,
  ...PAGE_ENGINE_HOST_MESSAGES,
  ...MODEL_FILE_HOST_MESSAGES,
  ...PROJECT_HOST_MESSAGES,
  ...EVERMIND_HOST_MESSAGES,
  ...MODEL_STUDIO_HOST_MESSAGES,
  ...SKILLS_HOST_MESSAGES,
  ...AUDIT_HOST_MESSAGES,
  ...CANVAS_HOST_MESSAGES,
  ...KNOWLEDGE_HOST_MESSAGES,
  ...AGENT_WORLD_HOST_MESSAGES,
  /** The World's HQ room (`agentWorld/worldRoomHost.ts`), answered by the same World panel. */
  ...AGENT_WORLD_ROOM_MESSAGES,
] as const;

export type SharedHostMessage = (typeof SHARED_HOST_MESSAGES)[number];
export type BrainHostMessage = (typeof BRAIN_HOST_MESSAGES)[number];
export type PageEngineHostMessage = (typeof PAGE_ENGINE_HOST_MESSAGES)[number];
export type ProjectHostMessage = (typeof PROJECT_HOST_MESSAGES)[number];
export type EvermindHostMessage = (typeof EVERMIND_HOST_MESSAGES)[number];
export type ModelStudioHostMessage = (typeof MODEL_STUDIO_HOST_MESSAGES)[number];
export type AuditHostMessage = (typeof AUDIT_HOST_MESSAGES)[number];
export type CanvasHostMessage = (typeof CANVAS_HOST_MESSAGES)[number];

/** The name of any message the webview sends to the host. */
export type HostMessageType = (typeof HOST_MESSAGES)[number];

/**
 * HOST → WEBVIEW: the composer commands' `/help` model, recomputed after `init` (a
 * workspace folder was added/removed, a folder's manifest (`.builderforce/builderforce.json`) changed —
 * `composerCommands/helpRefresh.ts`). The webview replaces the model it took from
 * `init.composerCommands` (`webview/src/chat/useComposerCommands.ts`).
 */
export const COMPOSER_COMMANDS_FRAME = 'composer.commands' as const;

export interface ComposerCommandsFrame {
  type: typeof COMPOSER_COMMANDS_FRAME;
  composerCommands: import('@seanhogg/builderforce-brain-embedded/composerCommands').ComposerCommandsInit;
}

/**
 * HOST → WEBVIEW: the reply of an acknowledged composer command (`composer.input` answered
 * `{ handled: true, jobId }`), pushed when the command finishes — however long it waited on the
 * person (brain-embedded's `startComposerJob`). The host has already recorded the reply row (`recorded`).
 */
export const COMPOSER_REPLY_FRAME = 'composer.reply' as const;

export interface ComposerReplyFrame extends ComposerJobReply {
  type: typeof COMPOSER_REPLY_FRAME;
}

// The Agent World frames (`agentWorld.event`, the `agentWorld.replay` request) live in `./agentWorldFrames`.

/** One launcher output line, as the Environments panel's log view reads it (same shape as the canvas `RunLogLine`). */
export interface LauncherEnvironmentLogLine {
  serviceId: string;
  text: string;
  at: number;
  source?: 'runtime';
}

/** One running launcher's environment: its id, the runtime's own projection (`projectEnvironment`; plain JSON) and its recent output. */
export interface LauncherEnvironmentEntry {
  id: string;
  view: import('@seanhogg/builderforce-webcontainers-core/app/view').EnvironmentView;
  logs?: LauncherEnvironmentLogLine[];
}

/**
 * HOST → WEBVIEW: every running launcher's environment, whole, re-posted (coalesced) whenever one changes or one
 * appears or leaves — and in answer to `environments.sync`. The Environments panel's launcher source replaces its list.
 */
export const LAUNCHER_ENVIRONMENTS_FRAME = 'environments.frame' as const;

export interface LauncherEnvironmentsFrame {
  type: typeof LAUNCHER_ENVIRONMENTS_FRAME;
  environments: LauncherEnvironmentEntry[];
}

/** What the panel may ask of a launcher's runtime (`environments.command`). */
export const LAUNCHER_ENVIRONMENT_COMMANDS = ['restart', 'stopService', 'startService', 'stopEnvironment'] as const;
export type LauncherEnvironmentCommand = (typeof LAUNCHER_ENVIRONMENT_COMMANDS)[number];

export function isLauncherEnvironmentCommand(value: unknown): value is LauncherEnvironmentCommand {
  return typeof value === 'string' && (LAUNCHER_ENVIRONMENT_COMMANDS as readonly string[]).includes(value);
}

/**
 * Prove a host's `switch` covered every message in its slice.
 *
 * Call it in the `default` branch with the narrowed `msg.type`. Once every case is
 * present TypeScript narrows that value to `never` and the call compiles; the
 * moment a name is added to this file and not to that switch, it does not — which
 * is the whole point, because the runtime symptom is silence.
 *
 * It returns rather than throws: an unrecognised message at RUNTIME (an older
 * webview bundle against a newer host, which is a real state during an upgrade)
 * must be ignored, not crash the panel.
 */
export function assertHandled(_exhausted: never): void {
  /* compile-time only */
}

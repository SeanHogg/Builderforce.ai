import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import * as readline from "node:readline";
import { Readable, Writable } from "node:stream";
import * as vscode from "vscode";
import {
  ClientSideConnection,
  PROTOCOL_VERSION,
  ndJsonStream,
  type ContentBlock,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionUpdate,
  type StopReason,
} from "@agentclientprotocol/sdk";
import type { ResolvedLocalAgent } from "../agents/localAgentTypes";
import { hostLog } from "../host/hostLog";
import { AbortedError, rejectOnAbort, withCancelGrace } from "./abortable";
import { AcpAuthRequiredError, AgentUnavailableError, isAuthFailure } from "./acpErrors";
import { clipLogLine, createRepeatLog, stderrLineKey } from "./acpRepeatLog";
import { mergeEnv } from "./mergeEnv";
import { stopProcess } from "./stopProcess";
import { reportAgentEnd, type MissingAgent } from "./reportAgentEnd";

/** How many of the agent's last stderr lines ride the error shown when it stops. */
const STDERR_TAIL_LINES = 10;
const LOG_PREFIX = "[acp runtime]";

/** Where the person's answer to a tool-call approval comes from: the editor's modal, or the chat's own confirm card. */
export type AcpPermissionHandler = (request: RequestPermissionRequest, sessionId: string) => Promise<RequestPermissionResponse>;

/** One turn asked of an ACP agent. */
export interface AcpTurnInput {
  /** What the person said (and attached), as ACP content blocks. */
  prompt: ContentBlock[];
  /** The agent session this chat already is (the previous turn's result); a new one is opened when absent or no longer usable. */
  sessionId?: string;
  /** Who answers THIS turn's approvals (the webview's confirm card); the client's own handler answers when absent. */
  permissions?: AcpPermissionHandler;
  /** Aborted when the turn is cancelled: the agent is asked to cancel it. */
  signal: AbortSignal;
}

/** One spawned agent process and the connection spoken to it. */
interface LiveRuntime {
  agent: ResolvedLocalAgent;
  child: ChildProcessWithoutNullStreams;
  connection: ClientSideConnection;
  /** Sessions opened or loaded on THIS process - a session id from a process that has since exited is not one of them. */
  sessions: Set<string>;
  /** Sessions being re-loaded: the agent replays their history as updates, which are not a turn's output. */
  replaying: Set<string>;
  /** The turn in flight per session: where its updates are written. */
  writers: Map<string, (update: SessionUpdate) => void>;
  /** The turn in flight per session: who answers its approvals, when not the client's own handler. */
  approvers: Map<string, AcpPermissionHandler>;
  /** What `initialize` advertised. */
  canLoadSession: boolean;
  hasAuthMethods: boolean;
  /** Settles with the reason once the process is gone or the connection closed. */
  ended: Promise<string>;
  /** Set when WE stop it (disposal, a failed handshake): its exit is not reported as a failure. */
  stopping: boolean;
  /** Set once its end has been handled. */
  gone: boolean;
  /** `promptCapabilities.image` from `initialize`: whether image blocks may be sent. */
  canSendImages: boolean;
}

/** How long a cancelled turn is waited for before the agent process is stopped. */
export const CANCEL_GRACE_MS = 10_000;

/** The prompt, minus the picture blocks an agent that did not advertise image prompts cannot take (said in the log). */
function promptFor(runtime: LiveRuntime, prompt: ContentBlock[]): ContentBlock[] {
  if (runtime.canSendImages) return prompt;
  const kept = prompt.filter((block) => block.type !== "image");
  if (kept.length !== prompt.length) hostLog(`${LOG_PREFIX} ${prompt.length - kept.length} picture(s) were not sent: ${runtime.agent.label} does not accept image prompts`);
  return kept;
}

/**
 * The VS Code extension as an ACP CLIENT of ONE local agent (BuilderForce's runtime, Claude Code, Codex, ...): one process per
 * workspace, spawned lazily on the first turn (resolved file, no shell) and respawned on the next turn after it exits. Tool-call
 * approvals are answered by the injected {@link AcpPermissionHandler}; session updates go to the turn's writer, so the native chat
 * participant and the webview run each render them their own way.
 */
export class AcpRuntimeClient implements vscode.Disposable {
  private current: LiveRuntime | undefined;
  private starting: Promise<LiveRuntime> | undefined;
  private disposed = false;
  /** Out-of-turn updates, counted per session+kind: dropped chunks never log one line each. */
  private readonly outOfTurn = createRepeatLog(hostLog);
  /** Turns requested and not yet settled. */
  private inFlight = 0;

  /** `launch` is read at each spawn, so a changed setting applies from the next process start. */
  constructor(
    private readonly launch: () => Promise<ResolvedLocalAgent>,
    private readonly cwd: string,
    private readonly permissions: AcpPermissionHandler,
  ) {}

  /** Run one turn on the agent; answers the session it ran on (for the chat's next turn) and how the turn ended. */
  async runTurn(input: AcpTurnInput, write: (update: SessionUpdate) => void): Promise<{ sessionId: string; stopReason: StopReason | undefined }> {
    // Counted from the request, so a process that dies while it is still starting is reported by the turn that waits on it, once.
    this.inFlight += 1;
    try {
      return await this.turn(input, write);
    } finally {
      this.inFlight -= 1;
    }
  }

  private async turn(input: AcpTurnInput, write: (update: SessionUpdate) => void): Promise<{ sessionId: string; stopReason: StopReason | undefined }> {
    let runtime: LiveRuntime;
    try {
      // A cancel during a slow first start (an `npx` download, the handshake) kills the starting process instead of waiting on it.
      runtime = await rejectOnAbort(this.runtime(), input.signal, () => this.stopStarting());
    } catch (error) {
      if (error instanceof AbortedError) return { sessionId: input.sessionId ?? "", stopReason: "cancelled" };
      throw error;
    }
    try {
      const sessionId = await this.sessionFor(runtime, input.sessionId);
      if (input.signal.aborted) return { sessionId, stopReason: "cancelled" };
      const cancel = (): void => {
        void runtime.connection
          .cancel({ sessionId })
          .catch((e: unknown) => hostLog(`${LOG_PREFIX} cancelling session ${sessionId} failed: ${String(e)}`));
      };
      this.outOfTurn.reset(`${sessionId}:`);
      runtime.writers.set(sessionId, write);
      if (input.permissions) runtime.approvers.set(sessionId, input.permissions);
      input.signal.addEventListener("abort", cancel, { once: true });
      try {
        // A cancelled agent that never answers is stopped after the grace, and the turn settles as cancelled.
        const { stopReason } = await withCancelGrace(
          untilEnded(runtime, runtime.connection.prompt({ sessionId, prompt: promptFor(runtime, input.prompt) })),
          input.signal,
          CANCEL_GRACE_MS,
          () => {
            hostLog(`${LOG_PREFIX} ${runtime.agent.label} did not answer a cancel within ${CANCEL_GRACE_MS} ms; stopping it`);
            stop(runtime);
          },
          { stopReason: "cancelled" as StopReason },
        );
        return { sessionId, stopReason };
      } finally {
        input.signal.removeEventListener("abort", cancel);
        runtime.writers.delete(sessionId);
        runtime.approvers.delete(sessionId);
      }
    } catch (error) {
      if (runtime.hasAuthMethods && isAuthFailure(error)) throw new AcpAuthRequiredError(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.current) stop(this.current);
    // A process still being started is stopped when its start lands (the start's own failure went to the turn that asked for it).
    void this.starting?.then(stop, () => undefined);
  }

  /** Stop the process a turn is waiting to see start. */
  private stopStarting(): void {
    if (this.starting && this.current) stop(this.current);
  }

  /** The stored session when this process still has it or the agent can load it back; otherwise a new one. */
  private async sessionFor(runtime: LiveRuntime, stored: string | undefined): Promise<string> {
    if (stored && runtime.sessions.has(stored)) return stored;
    if (stored && runtime.canLoadSession) {
      runtime.replaying.add(stored);
      try {
        await untilEnded(runtime, runtime.connection.loadSession({ sessionId: stored, cwd: this.cwd, mcpServers: [] }));
        runtime.sessions.add(stored);
        return stored;
      } catch (e) {
        // A session the agent no longer has is the common case; the chat continues in a fresh one.
        hostLog(`${LOG_PREFIX} loading session ${stored} failed (${String(e)}); opening a new session`);
      } finally {
        runtime.replaying.delete(stored);
      }
    }
    const { sessionId } = await untilEnded(runtime, runtime.connection.newSession({ cwd: this.cwd, mcpServers: [] }));
    runtime.sessions.add(sessionId);
    return sessionId;
  }

  private runtime(): Promise<LiveRuntime> {
    if (this.disposed) return Promise.reject(new Error(`${LOG_PREFIX} the client was disposed`));
    if (this.current && !this.starting) return Promise.resolve(this.current);
    this.starting ??= this.start().finally(() => {
      this.starting = undefined;
    });
    return this.starting;
  }

  private async start(): Promise<LiveRuntime> {
    let agent: ResolvedLocalAgent;
    try {
      agent = await this.launch();
    } catch (e) {
      if (e instanceof AgentUnavailableError) {
        void reportAgentEnd(e.message, { agentId: e.agentId, label: e.label, command: e.command }).catch((err: unknown) =>
          hostLog(`${LOG_PREFIX} reporting that ${e.label} is unavailable failed: ${String(err)}`));
      }
      throw e;
    }
    // Disposed while the launch was being resolved: nothing may start on a client that is gone.
    if (this.disposed) throw new Error(`${LOG_PREFIX} the client was disposed`);
    const { spawn: spec } = agent;
    const child = spawn(spec.file, spec.args, {
      cwd: this.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: false,
      env: mergeEnv(process.env, agent.env),
      ...(spec.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
    });
    const stderrTail = collectStderr(child);
    const writers = new Map<string, (update: SessionUpdate) => void>();
    const replaying = new Set<string>();
    const approvers = new Map<string, AcpPermissionHandler>();
    // The listeners below fire on a later tick, after `runtime` (declared further down, synchronously) exists.
    const exited = new Promise<string>((resolve) => {
      child.on("error", (error) => {
        const reason = vscode.l10n.t("The {0} agent failed: {1}", agent.label, error.message);
        resolve(reason);
        const missing: MissingAgent | undefined = (error as NodeJS.ErrnoException).code === "ENOENT" ? { agentId: agent.id, label: agent.label, command: spec.file } : undefined;
        this.onEnded(runtime, reason, missing);
      });
      child.on("exit", (code, signal) => {
        const reason = vscode.l10n.t("The {0} agent exited ({1}). {2}", agent.label, String(signal ?? code), stderrTail().join("\n"));
        resolve(reason);
        // An idle, clean exit (code 0 with no turn running) is the agent finishing its own business, not a failure to toast.
        this.onEnded(runtime, reason, undefined, code === 0);
      });
    });
    child.stdin.on("error", (error) => hostLog(`${LOG_PREFIX} stdin: ${error.message}`));
    const connection = new ClientSideConnection(
      () => ({
        requestPermission: (params) => (approvers.get(params.sessionId) ?? this.permissions)(params, params.sessionId),
        sessionUpdate: async ({ sessionId, update }) => {
          const write = writers.get(sessionId);
          if (write) write(update);
          // No writer: the chunk is dropped here, before any state update or webview post; only a counter moves.
          else if (!replaying.has(sessionId)) this.outOfTurn.note(`${sessionId}:${update.sessionUpdate}`, `${LOG_PREFIX} ${update.sessionUpdate} for session ${sessionId} arrived outside a turn`);
        },
      }),
      // Node's web streams and the DOM lib's are the same objects under two declarations.
      ndJsonStream(
        Writable.toWeb(child.stdin) as unknown as WritableStream<Uint8Array>,
        Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>,
      ),
    );
    const closed = connection.closed.then(() => vscode.l10n.t("The {0} agent closed the connection.", agent.label));
    const runtime: LiveRuntime = {
      agent, child, connection, sessions: new Set(), replaying, writers, approvers,
      canLoadSession: false, hasAuthMethods: false, canSendImages: false,
      ended: Promise.race([exited, closed]), stopping: false, gone: false,
    };
    this.current = runtime;
    try {
      const init = await untilEnded(runtime, connection.initialize({ protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} }));
      runtime.canLoadSession = init.agentCapabilities?.loadSession === true;
      runtime.canSendImages = init.agentCapabilities?.promptCapabilities?.image === true;
      runtime.hasAuthMethods = (init.authMethods?.length ?? 0) > 0;
      if (this.disposed) throw new Error(`${LOG_PREFIX} the client was disposed`);
    } catch (e) {
      stop(runtime);
      if (this.current === runtime) this.current = undefined;
      throw e;
    }
    return runtime;
  }

  /**
   * The agent is gone: forget it (the next turn respawns) and, unless we stopped it, say why. `missing` is set when the spawn
   * failed because the command does not exist.
   */
  private onEnded(runtime: LiveRuntime, reason: string, missing?: MissingAgent, cleanExit = false): void {
    // A failed spawn can raise both `error` and `exit`: the first one speaks.
    if (runtime.gone) return;
    runtime.gone = true;
    if (this.current === runtime) this.current = undefined;
    if (runtime.stopping || this.disposed) return;
    // A turn in flight reports the failure through itself (its rejection, then `run.failed` or the chat error); a toast too would say it twice.
    // A missing command is the exception: its remedy (settings, in-process) lives in the toast.
    if (!missing && (this.inFlight > 0 || cleanExit)) return;
    void reportAgentEnd(reason, missing).catch((e: unknown) => hostLog(`${LOG_PREFIX} reporting the agent's end failed: ${String(e)}`));
  }
}

/**
 * A request that fails with the agent's end reason instead of hanging when the process dies first. A JSON-RPC error reply
 * (a plain `{ code, message }`) is raised as an `Error` carrying its `code`, so the caller shows its message and can read the code.
 */
function untilEnded<T>(runtime: LiveRuntime, request: Promise<T>): Promise<T> {
  return Promise.race([
    request.catch((e: unknown): never => {
      throw e instanceof Error ? e : Object.assign(new Error(rpcErrorMessage(e)), { code: (e as { code?: unknown } | null)?.code });
    }),
    runtime.ended.then((reason): never => {
      throw new Error(reason);
    }),
  ]);
}

function rpcErrorMessage(e: unknown): string {
  const message = typeof e === "object" && e !== null ? (e as { message?: unknown }).message : undefined;
  return typeof message === "string" ? message : JSON.stringify(e);
}

function stop(runtime: LiveRuntime): void {
  runtime.stopping = true;
  stopProcess(runtime.child);
}

/** Log every stderr line; answer the last few, for the error shown when the agent stops. */
function collectStderr(child: ChildProcessWithoutNullStreams): () => string[] {
  const tail: string[] = [];
  const repeats = createRepeatLog(hostLog);
  readline.createInterface({ input: child.stderr }).on("line", (rawLine) => {
    // An agent repeats the same failure (codex: its model refresh) on every refresh: log it once with a count, clipped.
    const line = clipLogLine(rawLine);
    repeats.note(stderrLineKey(rawLine), `${LOG_PREFIX} ${line}`);
    tail.push(line);
    if (tail.length > STDERR_TAIL_LINES) tail.shift();
  });
  return () => [...tail];
}

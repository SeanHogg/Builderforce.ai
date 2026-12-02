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
} from "@agentclientprotocol/sdk";
import { confirmToolCall } from "../chat/confirmToolCall";
import type { TurnSink } from "../chat/turnSink";
import { hostLog } from "../host/hostLog";
import { permissionResponseFor, sessionUpdateWriter } from "./acpTurnMapping";
import { useInProcessTransport } from "./agentRuntimeSettings";

/** The CLI subcommand that serves the Agent Client Protocol over stdio. */
const ACP_SUBCOMMAND = "acp";
/** How many of the runtime's last stderr lines ride the error shown when it stops. */
const STDERR_TAIL_LINES = 10;
const LOG_PREFIX = "[acp runtime]";

/** What one chat-session turn asks the ACP runtime. */
export interface AcpTurnInput {
  prompt: string;
  references: readonly vscode.ChatPromptReference[];
  /** The runtime session this chat already is (the previous turn's result); a new one is opened when absent or no longer live. */
  sessionId?: string;
  /** Aborted when the request is cancelled: the runtime is asked to cancel the turn. */
  signal: AbortSignal;
}

/** One spawned runtime and the connection spoken to it. */
interface LiveRuntime {
  child: ChildProcessWithoutNullStreams;
  connection: ClientSideConnection;
  /** Sessions opened on THIS process - a session id from a runtime that has since exited is not one of them. */
  sessions: Set<string>;
  /** The turn in flight per session: where its updates are written. */
  writers: Map<string, (update: SessionUpdate) => void>;
  /** Settles with the reason once the process is gone or the connection closed. */
  ended: Promise<string>;
  /** Set when WE stop it (disposal, a failed handshake): its exit is not reported as a failure. */
  stopping: boolean;
  /** Set once its end has been handled. */
  gone: boolean;
}

/**
 * The VS Code extension as an ACP CLIENT of a BuilderForce agent runtime (the opt-in `acp` value of
 * `builderforce.agentRuntime.transport`): one runtime process per workspace, spawned lazily on the first turn
 * (argv array, no shell) and respawned on the next turn after it exits. Tool-call approvals go through the same
 * modal as the in-process turn; session updates are written into the turn's {@link TurnSink} exactly as the
 * in-process turn's events are, so the chat view is unchanged.
 */
export class AcpRuntimeClient implements vscode.Disposable {
  private current: LiveRuntime | undefined;
  private starting: Promise<LiveRuntime> | undefined;
  private disposed = false;

  /** `command` is read at each spawn, so a changed setting applies from the next runtime start. */
  constructor(
    private readonly command: () => string,
    private readonly cwd: string,
  ) {}

  /** Run one turn on the runtime; answers the session it ran on, for the next turn of the same chat. */
  async runTurn(input: AcpTurnInput, sink: TurnSink): Promise<{ sessionId: string }> {
    const runtime = await this.runtime();
    const sessionId = input.sessionId && runtime.sessions.has(input.sessionId) ? input.sessionId : await openSession(runtime, this.cwd);
    if (input.signal.aborted) return { sessionId };
    const cancel = (): void => {
      void runtime.connection
        .cancel({ sessionId })
        .catch((e: unknown) => hostLog(`${LOG_PREFIX} cancelling session ${sessionId} failed: ${String(e)}`));
    };
    runtime.writers.set(sessionId, sessionUpdateWriter(sink));
    input.signal.addEventListener("abort", cancel, { once: true });
    try {
      await untilEnded(runtime, runtime.connection.prompt({ sessionId, prompt: promptBlocks(input) }));
    } finally {
      input.signal.removeEventListener("abort", cancel);
      runtime.writers.delete(sessionId);
    }
    return { sessionId };
  }

  dispose(): void {
    this.disposed = true;
    if (this.current) stop(this.current);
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
    const command = this.command();
    const child = spawn(command, [ACP_SUBCOMMAND], { cwd: this.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false });
    const stderrTail = collectStderr(child);
    const writers = new Map<string, (update: SessionUpdate) => void>();
    // The listeners below fire on a later tick, after `runtime` (declared further down, synchronously) exists.
    const exited = new Promise<string>((resolve) => {
      child.on("error", (error) => {
        const reason = vscode.l10n.t("The BuilderForce ACP runtime failed: {0}", error.message);
        resolve(reason);
        this.onEnded(runtime, reason, (error as NodeJS.ErrnoException).code === "ENOENT" ? command : undefined);
      });
      child.on("exit", (code, signal) => {
        const reason = vscode.l10n.t("The BuilderForce ACP runtime exited ({0}). {1}", String(signal ?? code), stderrTail().join("\n"));
        resolve(reason);
        this.onEnded(runtime, reason);
      });
    });
    child.stdin.on("error", (error) => hostLog(`${LOG_PREFIX} stdin: ${error.message}`));
    const connection = new ClientSideConnection(
      () => ({
        requestPermission,
        sessionUpdate: async ({ sessionId, update }) => {
          const write = writers.get(sessionId);
          if (write) write(update);
          else hostLog(`${LOG_PREFIX} ${update.sessionUpdate} for session ${sessionId} arrived outside a turn`);
        },
      }),
      // Node's web streams and the DOM lib's are the same objects under two declarations.
      ndJsonStream(
        Writable.toWeb(child.stdin) as unknown as WritableStream<Uint8Array>,
        Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>,
      ),
    );
    const closed = connection.closed.then(() => vscode.l10n.t("The BuilderForce ACP runtime closed the connection."));
    const runtime: LiveRuntime = { child, connection, sessions: new Set(), writers, ended: Promise.race([exited, closed]), stopping: false, gone: false };
    this.current = runtime;
    try {
      await untilEnded(runtime, connection.initialize({ protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} }));
    } catch (e) {
      stop(runtime);
      if (this.current === runtime) this.current = undefined;
      throw e;
    }
    return runtime;
  }

  /**
   * The runtime is gone: forget it (the next turn respawns) and, unless we stopped it, say why. `missingCommand` is set
   * when the spawn failed because the command does not exist.
   */
  private onEnded(runtime: LiveRuntime, reason: string, missingCommand?: string): void {
    // A failed spawn can raise both `error` and `exit`: the first one speaks.
    if (runtime.gone) return;
    runtime.gone = true;
    if (this.current === runtime) this.current = undefined;
    if (runtime.stopping || this.disposed) return;
    void reportRuntimeEnd(reason, missingCommand).catch((e: unknown) => hostLog(`${LOG_PREFIX} reporting the runtime's end failed: ${String(e)}`));
  }
}

async function openSession(runtime: LiveRuntime, cwd: string): Promise<string> {
  const { sessionId } = await untilEnded(runtime, runtime.connection.newSession({ cwd, mcpServers: [] }));
  runtime.sessions.add(sessionId);
  return sessionId;
}

/** Ask the person through the shared approval modal, and answer the runtime with the option that matches. */
async function requestPermission(params: RequestPermissionRequest): Promise<RequestPermissionResponse> {
  const label = params.toolCall.title ?? params.toolCall.toolCallId;
  const decision = await confirmToolCall({ label });
  const response = permissionResponseFor(decision, params.options);
  if (decision !== "cancelled" && response.outcome.outcome === "cancelled") {
    hostLog(`${LOG_PREFIX} the runtime offered no option for "${decision}" on "${label}"; answered cancelled`);
  }
  return response;
}

/**
 * A request that fails with the runtime's end reason instead of hanging when the process dies first. A JSON-RPC error
 * reply (a plain `{ code, message }`) is raised as an `Error`, so the chat shows its message.
 */
function untilEnded<T>(runtime: LiveRuntime, request: Promise<T>): Promise<T> {
  return Promise.race([
    request.catch((e: unknown): never => {
      throw e instanceof Error ? e : new Error(rpcErrorMessage(e));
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
  runtime.child.kill();
}

/** Log every stderr line; answer the last few, for the error shown when the runtime stops. */
function collectStderr(child: ChildProcessWithoutNullStreams): () => string[] {
  const tail: string[] = [];
  readline.createInterface({ input: child.stderr }).on("line", (line) => {
    hostLog(`${LOG_PREFIX} ${line}`);
    tail.push(line);
    if (tail.length > STDERR_TAIL_LINES) tail.shift();
  });
  return () => [...tail];
}

/** The person's words plus each `#file` / `#selection` reference as a resource link (every ACP agent must accept those). */
function promptBlocks(input: AcpTurnInput): ContentBlock[] {
  const blocks: ContentBlock[] = [{ type: "text", text: input.prompt }];
  for (const ref of input.references) {
    const uri = ref.value instanceof vscode.Uri ? ref.value : ref.value instanceof vscode.Location ? ref.value.uri : undefined;
    if (uri) blocks.push({ type: "resource_link", uri: uri.toString(), name: vscode.workspace.asRelativePath(uri) });
    else if (typeof ref.value === "string") blocks.push({ type: "text", text: ref.value });
    else hostLog(`${LOG_PREFIX} reference ${ref.id} has no URI or text; it was not sent to the runtime`);
  }
  return blocks;
}

/**
 * Surface the runtime's end. A command that does not exist gets the remedy: install the CLI, point the setting at it,
 * or switch back to the in-process runtime (one click).
 */
async function reportRuntimeEnd(reason: string, missingCommand: string | undefined): Promise<void> {
  if (missingCommand === undefined) {
    await vscode.window.showErrorMessage(reason);
    return;
  }
  const useInProcess = vscode.l10n.t("Use the in-process runtime");
  const pick = await vscode.window.showErrorMessage(
    vscode.l10n.t(
      'BuilderForce could not find the ACP runtime command "{0}". Install the BuilderForce CLI, set "builderforce.agentRuntime.acpCommand" to its full path, or switch the agent runtime back to in-process.',
      missingCommand,
    ),
    useInProcess,
  );
  if (pick === useInProcess) await useInProcessTransport();
}

/**
 * BuilderforceRelayService
 *
 * Persistent upstream WebSocket connection from builderForceAgents → Builderforce relay.
 * Bridges bidirectional chat:
 *   - Browser → AgentNodeRelayDO → upstream WS → this service → local gateway → agent
 *   - Agent → local gateway events → this service → upstream WS → AgentNodeRelayDO → browsers
 *
 * Also sends periodic HTTP heartbeats to keep lastSeenAt fresh in the DB.
 */

import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { evaluateRunWork, recordWorkSnapshot, type RunOutcomeRow } from "@builderforce/agent-run";
import { asksForChange } from "@builderforce/agent-stall";
import {
  type AgentEngine,
  type PolicyGate,
  coercePolicyGates,
  SIDE_EFFECT_GATES_WIRE_LEVEL,
  CURRENT_ENGINE_ID,
  resolveEngineById,
} from "@builderforce/agent-tools";
import { toPosixPath } from "@builderforce/code/walk";
import { WebSocket } from "ws";
import { AcpRelayChannels } from "../acp/relay-channels.js";
import { ACP_RELAY_FRAME } from "../acp/relay-stream.js";
import { buildAssignedCapabilityAppend } from "../agents/assigned-capabilities.js";
import { resolveRelayTaskModel } from "../agents/model-routing.js";
import { loadProjectContext, updateProjectContextFields } from "../builderforce/project-context.js";
import { projectDirPath } from "../builderforce/project-dir.js";
import type { IRelayService } from "../builderforce/relay-service.js";
import { GatewayClient, type GatewayClientOptions } from "../gateway/client.js";
import type { EventFrame } from "../gateway/protocol/index.js";
import { logDebug, logWarn, logRejection } from "../logger.js";
import { type OnPremRunSinks } from "../run/onPremAdapter.js";
import { OnPremAgentEngine } from "../run/onPremEngine.js";
import { configuredModelWindow } from "../run/onPremModelWindow.js";
import type { OutcomeScope } from "../run/outcomeReporter.js";
import { relayRunSinks } from "../run/relayRunSinks.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";
import type { RelayTaskEngine, EngineDispatch } from "./agent-engine.js";
import { onAgentEvent } from "./agent-events.js";
import { resolveApproval } from "./approval-gate.js";
import {
  makeCodingAgent,
  makeCodingFs,
  makeCodingGit,
  makeCodingHttp,
} from "./builderforce-coding-dispatch-adapters.js";
import { runCodingDispatch } from "./builderforce-coding-dispatch.js";
import {
  buildLocalMachineProfile,
  mergeBuilderforceContext,
  type AssignmentContextResponse,
} from "./builderforce-context.js";
import { builderforceAuthHeaders, fetchBuilderforce } from "./builderforce-http.js";
import {
  RelayHeartbeat,
  RelayLogPoller,
  RelayPresencePoller,
} from "./builderforce-relay-helpers.js";
import {
  createRemoteChunkQueue,
  createToolAuditPersister,
  type RemoteChunk,
  type ToolAuditEvent,
  type ToolAuditPersister,
} from "./builderforce-relay-outboxes.js";
import { resolveCodingSession } from "./coding-session-broker.js";
import { performHostEgress } from "./host-egress.js";
import { getKnowledgeLoop } from "./memory-bridge.js";
import {
  buildLateSteerReport,
  createLateSteerRegistry,
  lateSteerFromFrame,
  type LateSteer,
  type LateSteerReason,
} from "./relay-late-steers.js";
import { createSteeringChannel, type SteeringChannel } from "./relay-steering.js";
import {
  parseRemoteCallbackFrame,
  pushRemoteResultChunk,
  resolveRemoteResult,
} from "./remote-result-broker.js";
import {
  dispatchChunkToRemoteAgentNode,
  dispatchResultToRemoteAgentNode,
  type RemoteDispatchOptions,
} from "./remote-subagent.js";
import { createGitRepoSync } from "./repo-sync.js";
import {
  taskWorkspaceDir,
  buildTaskCloneUrl,
  taskBranchName,
  isCloned,
  detectTaskChanges,
  sweepStaleTaskWorkspaces,
  releaseTaskWorkspaceOnTerminal,
  type TaskTerminalState,
} from "./task-workspace.js";
import { setRelayHook } from "./workflow-telemetry.js";

function extractChatText(message: unknown): string {
  if (!message || typeof message !== "object") {
    return "";
  }
  const msg = message as { content?: unknown; text?: unknown };
  if (typeof msg.text === "string") {
    return msg.text;
  }
  if (!Array.isArray(msg.content)) {
    return "";
  }
  const parts: string[] = [];
  for (const block of msg.content) {
    if (!block || typeof block !== "object") {
      continue;
    }
    const text = (block as { text?: unknown }).text;
    if (typeof text === "string" && text.trim().length > 0) {
      parts.push(text);
    }
  }
  return parts.join("\n").trim();
}

function extractChatRole(message: unknown): "user" | "assistant" {
  if (!message || typeof message !== "object") {
    return "assistant";
  }
  const role = (message as { role?: unknown }).role;
  if (role === "user") {
    return "user";
  }
  return "assistant";
}

export type BuilderforceRelayOptions = {
  /** Base HTTP(S) URL of Builderforce, e.g. "https://api.builderforce.ai" */
  baseUrl: string;
  /** Numeric agentNode instance id (as string), from context.builderforce.instanceId */
  agentNodeId: string;
  /** Plaintext API key from BUILDERFORCE_API_KEY */
  apiKey: string;
  /** Local builderForceAgents gateway WebSocket URL. Defaults to ws://127.0.0.1:18789 */
  gatewayUrl?: string;
  /** Workspace path for updating .builderforce/context.yaml with assignment metadata. */
  workspaceDir?: string;
  /**
   * Origin (scheme://host[:port]) of THIS machine's own locally-configured Ollama
   * instance — i.e. `models.providers.ollama.baseUrl` from `.builderforce/config.yaml`,
   * normalized to its origin. Passed straight through to `performHostEgress` as the
   * one allowed carve-out for a `host.egress.request`: the cloud can ask this host to
   * call its OWN self-hosted Ollama over plain HTTP, but only the origin THIS machine
   * already configured for itself — never an origin named in the cloud request. Absent
   * when the tenant has no local Ollama connection configured.
   */
  ollamaLocalOrigin?: string;
  /**
   * Origin of THIS machine's own locally-configured FreeToken engine — the exact twin of
   * {@link ollamaLocalOrigin}, carrying the same "the host, not the cloud request, names
   * the origin" rule. Absent when the tenant has no local FreeToken connection
   * configured, which keeps that carve-out closed on every host that does not use one.
   */
  freetokenLocalOrigin?: string;
};

export class BuilderforceRelayService implements IRelayService {
  private ws: WebSocket | null = null;
  private closed = false;
  private backoffMs = 1000;
  private readonly heartbeat: RelayHeartbeat;
  private readonly logPoller: RelayLogPoller;
  private readonly presencePoller: RelayPresencePoller;
  private gatewayClient: GatewayClient | null = null;
  /** Browser ACP sessions (`acp.message` frames), served over {@link gatewayClient}. */
  private acpChannels: AcpRelayChannels | null = null;
  /** executionId from the last task.assign / task.broadcast dispatch, if any. */
  private pendingExecutionId: number | null = null;
  /** Abort handles for in-flight ticket runs (the one agent), keyed by executionId,
   *  so an `execution.cancel` frame from the portal can actually halt the run. */
  private readonly v2Aborts = new Map<number, AbortController>();
  /** Steering channels for in-flight V2 runs, keyed by executionId, so an
   *  `execution.message` frame from the portal reaches the live run as its
   *  next user turn instead of a chat session the run never reads. */
  private readonly v2Steering = new Map<number, SteeringChannel>();
  /** Steers that reached a V2 run after its last turn: held until the run has reported
   *  its terminal state, then handed to the API, which starts a follow-up run. */
  private readonly lateSteers = createLateSteerRegistry();
  /** The context window of a gateway model, from the models config read once at startup. */
  private readonly modelWindow = configuredModelWindow();
  /** Tracks pending remote task correlations so results can be sent back. */
  private pendingRemoteCorrelations = new Map<
    string,
    {
      correlationId: string;
      callbackAgentNodeId: string;
      callbackBaseUrl: string;
      accumulated: string;
    }
  >();
  /** Remote dispatch options, set after construction so result callbacks work. */
  private remoteDispatchOpts: RemoteDispatchOptions | null = null;
  /** Live output for remote sessions, coalesced per session before it goes over HTTP. */
  private readonly remoteChunks = createRemoteChunkQueue(
    (chunk: RemoteChunk) =>
      this.remoteDispatchOpts
        ? dispatchChunkToRemoteAgentNode(
            this.remoteDispatchOpts,
            chunk.callbackAgentNodeId,
            chunk.correlationId,
            chunk.piece,
          )
        : Promise.resolve(),
    (err) => logDebug(`[builderforce-relay] remote chunk dispatch failed: ${String(err)}`),
  );
  /** The durable tool-audit trail, batched (see builderforce-relay-outboxes.ts). */
  private readonly toolAudit: ToolAuditPersister;

  private readonly upstreamWsUrl: string;
  private readonly heartbeatHttpUrl: string;
  private readonly assignmentContextUrl: string;
  private readonly gatewayWsUrl: string;

  /**
   * Engine registry — the dependency-injection seam. Maps an engine id to its
   * {@link RelayTaskEngine} implementation; `dispatchTaskFromRelay` resolves by id and
   * calls `run()` instead of branching. Adding/swapping a runner is a registry entry.
   *
   * There is ONE engine — the current version ({@link CURRENT_ENGINE_ID}, the
   * one agent, `runAgent` via the on-prem adapter). Any legacy `engine` value on an old dispatch is ignored
   * and resolves to the current engine; the DI seam stays even with one engine so the
   * NEXT runner (a future V4) is a wiring change, not a branch.
   */
  private resolveEngine(engineId?: string): RelayTaskEngine {
    const current: RelayTaskEngine = {
      id: CURRENT_ENGINE_ID,
      run: (d, p) => this.runV2Engine(d, p),
    };
    const registry: Record<string, RelayTaskEngine> = { [current.id]: current };
    return resolveEngineById(registry, engineId);
  }

  private dispatchTaskFromRelay(payload: EngineDispatch): void {
    const lines = [
      `[Builderforce ${payload.sourceType}] ${payload.title}`,
      payload.description ? "" : undefined,
      payload.description,
      payload.executionId != null ? "" : undefined,
      payload.executionId != null ? `Execution ID: ${payload.executionId}` : undefined,
      payload.taskId != null ? `Task ID: ${payload.taskId}` : undefined,
    ].filter((line): line is string => typeof line === "string");

    const message = lines.join("\n").trim();
    if (!message) {
      return;
    }

    // Track executionId so we can report running/completed/failed back to Builderforce.
    if (payload.executionId != null) {
      this.pendingExecutionId = payload.executionId;
      void this.reportExecutionState(payload.executionId, "running");
    }

    // Resolve the runtime by id from the engine registry (DI seam) and run it —
    // no hard-coded V1/V2 branch. Adding/swapping a runner is a registry change;
    // removing V1 is deleting its registration. Both engines run out of the shared
    // per-ticket workspace.
    const engine = this.resolveEngine(payload.engine);
    const runEngine = () => {
      void engine.run(payload, message);
    };

    // Apply assigned artifacts FIRST, then run — both engines read the synced
    // persona registry / sidecar at run start, so the sync must complete before
    // the run begins (otherwise the agent races past its own capabilities).
    if (payload.artifacts) {
      void this.syncAssignedCapabilities(
        payload.artifacts,
        payload.executionId,
        payload.taskId,
      ).finally(runEngine);
    } else {
      runEngine();
    }
  }

  /**
   * Push assigned artifacts to the gateway (applies persona registry + writes the
   * sidecar) and record a `capabilities.load` event on the Observability timeline
   * (live frame + durable persist) so on-prem runs show which Skills/Personas/
   * Content were loaded — at parity with the cloud `capabilities.load` event.
   * Awaited before the run starts; never throws.
   */
  private async syncAssignedCapabilities(
    artifacts: { skills?: string[]; personas?: string[]; content?: string[] },
    executionId?: number,
    taskId?: number,
  ): Promise<void> {
    try {
      // The run's own workspace keys its sidecar, so concurrent tickets on this host
      // never share (or overwrite) one assignment list.
      const workspaceDir = this.runWorkspaceDir(taskId);
      await this.gatewayClient?.request("artifacts.sync", {
        artifacts,
        executionId,
        taskId,
        workspaceDir,
      });
    } catch (err) {
      logWarn(`[builderforce] artifacts.sync failed: ${String(err)}`);
    }

    const skills = artifacts.skills ?? [];
    const personas = artifacts.personas ?? [];
    const content = artifacts.content ?? [];
    if (!(skills.length || personas.length || content.length)) return;

    const summary = { skills, personas, content };
    this.toolAudit.emit({
      executionId,
      toolName: "capabilities.load",
      category: "context",
      args: summary,
    });
    logWarn(
      `[builderforce] capabilities.load: ${personas.length} persona(s), ${skills.length} skill(s), ${content.length} content`,
    );
  }

  /**
   * Ensure the shared per-ticket workspace exists and (once) holds a clone of the
   * task's bound repo. Returns the working directory both engines run in.
   */
  /** The directory a run works in: its ticket's shared workspace, or the base dir. */
  private runWorkspaceDir(taskId: number | undefined): string {
    const baseDir = this.opts.workspaceDir ?? process.cwd();
    return taskId != null ? taskWorkspaceDir(baseDir, taskId) : baseDir;
  }

  private async ensureTaskWorkspace(
    taskId: number | undefined,
    repo?: { repoId: string; defaultBranch: string | null },
  ): Promise<string> {
    const cwd = this.runWorkspaceDir(taskId);
    await fs.mkdir(cwd, { recursive: true }).catch(() => {
      // error-logging: falls back to baseDir when the run dir cannot be created
    });
    if (repo?.repoId && taskId != null) {
      // Modular repo preparation through the shared strategy: clone once, then on
      // reuse refresh to the latest default branch ONLY when the tree is clean —
      // the ticket workspace accumulates uncommitted WIP across runs, which the
      // strategy preserves rather than clobbering. Finally land on the ticket
      // branch (idempotent) so every change stays pending on it.
      const repoSync = createGitRepoSync(makeCodingGit({ apiKey: this.opts.apiKey }));
      const cloneUrl = buildTaskCloneUrl(
        normalizeBaseUrl(this.opts.baseUrl),
        this.opts.agentNodeId,
        repo.repoId,
      );
      const prep = await repoSync.prepare({
        dir: cwd,
        repo: { cloneUrl, defaultBranch: repo.defaultBranch ?? null },
        workBranch: taskBranchName(taskId),
        mode: "ticket-branch",
      });
      if (!prep.ok) {
        logWarn(`[builderforce] task ${taskId} repo sync failed: ${prep.error}`);
      } else if (prep.preservedLocalChanges) {
        logWarn(`[builderforce] task ${taskId}: preserved uncommitted WIP, skipped refresh`);
      }
    }
    return cwd;
  }

  /**
   * Commit ALL of the ticket workspace's changes to the ticket branch and push —
   * so every file the agent touched (PRD, code, tests, …) becomes a pending change
   * on the branch, with a PR opened/kept open. Runs after each agent run and on
   * Done. No-ops when nothing changed. Never throws.
   */
  private async commitAndPushTicketBranch(
    taskId: number,
    repo: { repoId: string; defaultBranch: string | null },
    title: string,
    agentLabel: string,
  ): Promise<boolean> {
    const dir = taskWorkspaceDir(this.opts.workspaceDir ?? process.cwd(), taskId);
    if (!(await isCloned(dir))) return false;
    const git = makeCodingGit({ apiKey: this.opts.apiKey });
    const branch = taskBranchName(taskId);
    try {
      const { changed } = await git.commitAll(
        dir,
        `BuilderForce: task ${taskId} — ${title} (by ${agentLabel})`.trim(),
      );
      if (!changed) return false; // nothing new to push
      const base = normalizeBaseUrl(this.opts.baseUrl);
      await git.push(dir, buildTaskCloneUrl(base, this.opts.agentNodeId, repo.repoId), branch);
      // Open/keep a PR so the pending changes are reviewable (idempotent server-side).
      const response = await fetchBuilderforce(
        `${base}/api/agent-hosts/${this.opts.agentNodeId}/tasks/${taskId}/pull-request`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ branch, base: repo.defaultBranch ?? undefined, title }),
          signal: AbortSignal.timeout(30_000),
        },
        this.opts.apiKey,
      );
      if (!response.ok)
        logWarn(`[builderforce] task ${taskId}: pull request request failed (${response.status})`);
      logWarn(`[builderforce] task ${taskId}: pushed pending changes to ${branch}`);
      return response.ok;
    } catch (err) {
      logWarn(`[builderforce] task ${taskId} commit/push failed: ${String(err)}`);
      return false;
    }
  }

  /** Diff the ticket workspace and emit one attributed file.change per change. */
  private async emitTaskChanges(
    cwd: string,
    agentLabel: string,
    executionId: number | undefined,
    taskId: number | undefined,
  ): Promise<void> {
    for (const ch of await detectTaskChanges(cwd, agentLabel)) {
      this.sendToRelay({
        type: "file.change",
        executionId,
        taskId,
        path: ch.path,
        change: ch.change,
        agent: ch.agent,
        ts: new Date().toISOString(),
      });
    }
  }

  /** The project (from the linked workspace's context) and ticket a run's outcome row is scoped to. */
  private async outcomeScope(taskId?: number): Promise<OutcomeScope> {
    let projectId: number | undefined;
    try {
      const raw = (await loadProjectContext(this.opts.workspaceDir ?? process.cwd()))?.builderforce
        ?.projectId;
      const parsed = raw ? Number(raw) : NaN;
      if (Number.isInteger(parsed) && parsed > 0) projectId = parsed;
    } catch (err) {
      logDebug(`[relay] no project context for the outcome row: ${String(err)}`);
    }
    return {
      ...(projectId !== undefined ? { projectId } : {}),
      ...(taskId !== undefined ? { taskId } : {}),
    };
  }

  /**
   * The current engine path. Runs the ONE agent (`runAgent`, through the on-prem adapter)
   * against the workspace, forwarding its events onto the relay frames the portal renders
   * (chat.message for assistant text, tool.audit for tool calls), then reports the
   * terminal execution state.
   */
  private async runV2Engine(payload: EngineDispatch, prompt: string): Promise<void> {
    const agentLabel = payload.agentLabel?.trim() || "BuilderForce-V2";
    const relaySinks = relayRunSinks({
      executionId: payload.executionId,
      // The run's row is scoped to the project this host is linked to and the ticket it was dispatched for.
      outcomeScope: await this.outcomeScope(payload.taskId),
      sendToRelay: (frame) => this.sendToRelay(frame),
      emitAudit: (event) => this.toolAudit.emit(event),
      persistAudit: (event) => this.persistToolAudit(event),
    });
    const ticket =
      payload.taskId != null &&
      asksForChange([payload.title, payload.description].filter(Boolean).join("\n"))
        ? { id: String(payload.taskId), criteria: [payload.title ?? `Task ${payload.taskId}`] }
        : undefined;
    let pendingOutcome: RunOutcomeRow | undefined;
    const sinks: OnPremRunSinks = ticket
      ? {
          ...relaySinks,
          onOutcome(row) {
            pendingOutcome = row;
          },
        }
      : relaySinks;
    const publishOutcome = async (reviewRequested = false): Promise<void> => {
      if (!pendingOutcome || !ticket) return;
      const row = pendingOutcome;
      pendingOutcome = undefined;
      const ledger = {};
      recordWorkSnapshot(
        ledger,
        "relay-ticket",
        [ticket],
        reviewRequested
          ? [{ id: ticket.id, status: "in_review", detail: "Relay confirmed the pull request" }]
          : [],
      );
      try {
        relaySinks.onOutcome?.({ ...row, work: evaluateRunWork(ledger) });
        await this.toolAudit.flush();
      } catch (error) {
        logWarn(`[builderforce] task ${ticket.id}: outcome reporting failed: ${String(error)}`);
      }
    };

    // One shared ephemeral workspace per ticket — every agent on the task works
    // out of it (the ticket is the shared context). Clone happens once.
    const cwd = await this.ensureTaskWorkspace(payload.taskId, payload.repo);

    // Assigned Skills/Personas/Content → ahead of the task in the system prompt (the
    // V2 run path injects nothing otherwise). Mirrors the V1 embedded injection.
    const appendSystemPrompt = await buildAssignedCapabilityAppend(cwd);

    // Register an abort handle so an `execution.cancel` frame can stop this run.
    const abortController = new AbortController();
    // …and a steering channel so an `execution.message` frame can reach the run.
    const steering = createSteeringChannel();
    if (payload.executionId != null) {
      this.v2Aborts.set(payload.executionId, abortController);
      this.v2Steering.set(payload.executionId, steering);
      this.lateSteers.open(payload.executionId);
    }

    // Drive the on-prem run through the SHARED `AgentEngine` contract (the same
    // interface the cloud `CloudToolLoopEngine` implements) — so a future V4 is a
    // sibling `AgentEngine` constructed here, not a rewrite of this path (PRD 12).
    const engine: AgentEngine = new OnPremAgentEngine({
      cwd,
      // Model calls go to `${anthropicBaseUrl}/v1/chat/completions` on the gateway's
      // `/llm` mount.
      anthropicBaseUrl: `${normalizeBaseUrl(this.opts.baseUrl)}/llm`,
      gatewayAuthKey: this.opts.apiKey,
      // Declare what this run IS to the gateway: a self-hosted host execution. The
      // gateway attributes usage from it and — for a CLOUD runner declaring
      // `cloud` — applies the fail-closed BYO rule (GAP-B2/B4), which on-prem
      // traffic is deliberately exempt from.
      surface: "on_prem",
      ...(payload.executionId != null ? { executionId: payload.executionId } : {}),
      abortController,
      steering,
      sinks,
      ...(ticket ? { work: { assigned: [ticket], settleAfterRun: true } } : {}),
      // The run's code map, into the same shared facts store every runtime writes to
      // (paths are relative to the ticket workspace). Fire-and-forget.
      commitMemory: (consolidated) => getKnowledgeLoop()?.commitConsolidated?.(consolidated),
      // A steer the run never reached goes back as a late steer (a follow-up run), not nowhere.
      onLateSteers: (late) => {
        if (payload.executionId == null) return;
        for (const steer of late) this.lateSteers.hold(payload.executionId, steer);
      },
      // The context window of the model, from the host's own models config (none ⇒ unknown).
      window: this.modelWindow,
    });
    // The terminal state this run ended in, or null when it completed normally (the
    // ticket stays open and KEEPS its workspace — it is the shared ticket context).
    // Every non-null value releases the workspace in the `finally` below (GAP-W2):
    // before this, only the Done path tore down, so an errored/cancelled run leaked
    // `.builderforce/tasks/<taskId>` (and its clone) until the 24h stale sweep.
    let terminal: TaskTerminalState | null = null;
    try {
      let result: { ok: boolean; text: string; cancelled: boolean; finished: boolean };
      try {
        const run = await engine.run({
          // Assigned Skills/Personas/Content ride as the system prompt (the adapter
          // engine folds it into the prompt); the task message is the user content.
          systemPrompt: appendSystemPrompt,
          userContent: prompt,
          // A dispatch that pinned no model is routed here, on this host's chain,
          // through the shared router (role `code`); none eligible → engine default.
          model: payload.model ?? (await resolveRelayTaskModel({ prompt })),
          signal: abortController.signal,
          ...(payload.policyGates?.length ? { policy: { gates: payload.policyGates } } : {}),
        });
        result = { ok: run.ok, text: run.output, cancelled: run.cancelled, finished: run.finished };
      } finally {
        if (payload.executionId != null) {
          this.v2Aborts.delete(payload.executionId);
          this.v2Steering.delete(payload.executionId);
        }
        // Run end: land the batched audit trail before the terminal state is reported,
        // so a finished run's timeline is complete when the portal shows it finished.
        await this.toolAudit.flush();
      }

      // If the run was cancelled, the API already flipped the row to CANCELLED (a
      // terminal state); don't report completed/failed over it. The workspace is
      // still committed/pushed + released by the terminal hook below.
      if (abortController.signal.aborted) {
        await this.emitTaskChanges(cwd, agentLabel, payload.executionId, payload.taskId);
        await publishOutcome();
        terminal = "cancelled";
        return;
      }

      // Attribute the files this agent changed (traceability), then commit + push
      // them to the ticket branch as pending changes.
      await this.emitTaskChanges(cwd, agentLabel, payload.executionId, payload.taskId);
      let reviewRequested = false;
      if (payload.taskId != null && payload.repo?.repoId) {
        reviewRequested = await this.commitAndPushTicketBranch(
          payload.taskId,
          payload.repo,
          payload.title ?? `Task ${payload.taskId}`,
          agentLabel,
        );
      }
      await publishOutcome(reviewRequested);

      // A stop command steered in ends the run without a cancel frame, so the portal does not
      // know: it is reported cancelled here. A run that neither finished nor was stopped (it
      // parked on a person, or ran out of steps) did not complete, whatever `ok` says.
      const state = result.cancelled
        ? "cancelled"
        : result.finished && result.ok
          ? "completed"
          : "failed";
      if (payload.executionId != null) {
        await this.reportExecutionState(
          payload.executionId,
          state,
          state === "completed"
            ? { result: result.text }
            : { errorMessage: result.text || "The run ended before it finished." },
        );
      }
      if (state === "cancelled") terminal = "cancelled";
      else if (state === "failed") terminal = "failed";
    } catch (err) {
      // The engine threw before it could report anything — still a terminal end.
      const message = err instanceof Error ? err.message : String(err);
      logWarn(`[builderforce] V2 run failed: ${message}`);
      terminal = "aborted";
      if (payload.executionId != null) {
        await this.reportExecutionState(payload.executionId, "failed", { errorMessage: message });
      }
    } finally {
      await publishOutcome();
      if (payload.taskId != null && terminal) {
        await this.releaseTaskWorkspace(terminal, {
          taskId: payload.taskId,
          ...(payload.title ? { title: payload.title } : {}),
          ...(payload.repo?.repoId ? { repoId: payload.repo.repoId } : {}),
          defaultBranch: payload.repo?.defaultBranch ?? null,
        });
      }
      // Hand back any steer that arrived after the last turn — only now, once the run has
      // reported its terminal state and pushed its branch, so the API starts the follow-up
      // on a finished run and the follow-up builds on this run's committed work.
      if (payload.executionId != null) {
        const late = this.lateSteers.drain(payload.executionId);
        if (late.length > 0) void this.reportLateSteers(payload.executionId, "run_finishing", late);
      }
    }
  }

  /**
   * Finalize a ticket on Done: a final commit + push of any remaining changes to
   * the ticket branch (the per-run commits already pushed earlier ones), then tear
   * the workspace down. Never throws.
   */
  private async finalizeTask(payload: {
    taskId: number;
    title?: string;
    repoId?: string;
    defaultBranch?: string | null;
  }): Promise<void> {
    await this.releaseTaskWorkspace("done", payload);
  }

  /**
   * Release the ticket workspace on a terminal state — the ONE teardown path.
   *
   * Done, failed, cancelled and aborted all land here: the work on disk is first
   * committed + pushed to the ticket branch (so nothing is lost — a later run
   * re-clones the branch), then `.builderforce/tasks/<taskId>` is removed. The
   * ordering + the "release even if the push fails" guarantee live in the shared
   * {@link releaseTaskWorkspaceOnTerminal} hook, not here (GAP-W2). Never throws.
   */
  private async releaseTaskWorkspace(
    state: TaskTerminalState,
    payload: {
      taskId: number;
      title?: string;
      repoId?: string;
      defaultBranch?: string | null;
    },
  ): Promise<void> {
    const baseDir = this.opts.workspaceDir ?? process.cwd();
    const dir = taskWorkspaceDir(baseDir, payload.taskId);
    const repoId = payload.repoId;
    const preserve = repoId
      ? async () => {
          if (!(await isCloned(dir))) return;
          await this.commitAndPushTicketBranch(
            payload.taskId,
            { repoId, defaultBranch: payload.defaultBranch ?? null },
            payload.title ?? `Task ${payload.taskId}`,
            "BuilderForce",
          );
        }
      : undefined;
    const result = await releaseTaskWorkspaceOnTerminal({
      baseDir,
      taskId: payload.taskId,
      state,
      ...(preserve ? { preserve } : {}),
    });
    if (!result.released) {
      logWarn(
        `[builderforce] task ${payload.taskId}: workspace release (${state}) did not complete`,
      );
    }
  }

  /**
   * Handle a swimlane `agent_dispatch` frame end-to-end: clone the bound repo
   * through the host git-proxy, run the embedded agent against it, push, open a
   * PR, and report the terminal result. Never throws — runCodingDispatch always
   * reports a terminal result so the stage can't hang.
   */
  private async handleAgentDispatch(dispatchId: string): Promise<void> {
    const workspaceDir = this.opts.workspaceDir ?? process.cwd();
    try {
      await runCodingDispatch(
        {
          http: makeCodingHttp({
            baseUrl: this.opts.baseUrl,
            agentNodeId: this.opts.agentNodeId,
            apiKey: this.opts.apiKey,
          }),
          git: makeCodingGit({ apiKey: this.opts.apiKey }),
          // Disk port for the REPO-LESS path: a project with no connected git repo
          // codes against its IDE workspace instead of degrading to prose.
          fs: makeCodingFs(),
          agent: makeCodingAgent(() => this.gatewayClient),
          baseUrl: normalizeBaseUrl(this.opts.baseUrl),
          workspaceDir,
          joinPath: (...parts: string[]) => path.join(...parts),
        },
        dispatchId,
      );
    } catch (err) {
      logWarn(`[builderforce] agent_dispatch ${dispatchId} failed: ${String(err)}`);
    }
  }

  /**
   * Report execution lifecycle state back to Builderforce.
   * Fire-and-forget — errors are logged but never surfaced to the caller.
   */
  /**
   * Persist a timeline event that has NO live `tool.audit` frame (`agent.message`,
   * whose live form is `chat.message`; `steer.dropped`) over HTTP, batched. An event
   * that is also shown live goes through `toolAudit.emit` instead, which writes it
   * exactly once — via the relay DO, or over HTTP while the socket is down.
   * Fire-and-forget; never surfaces errors.
   */
  private persistToolAudit(event: ToolAuditEvent): void {
    this.toolAudit.persist(event);
  }

  /**
   * Hand steers this host could not deliver back to the API, which starts a follow-up
   * run for them (`POST /api/agent-hosts/:id/late-steers` → `dispatchLateSteerFollowUp`,
   * idempotent on each steer's row id). If the API cannot be reached, or takes none of
   * them, the steer is still never silent: the pre-decision `steer.dropped` row is
   * written, naming why.
   */
  private async reportLateSteers(
    executionId: number,
    reason: LateSteerReason,
    steers: LateSteer[],
  ): Promise<void> {
    const base = normalizeBaseUrl(this.opts.baseUrl);
    const url = `${base}/api/agent-hosts/${this.opts.agentNodeId}/late-steers`;
    let handled = false;
    try {
      const res = await fetchBuilderforce(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildLateSteerReport(executionId, reason, steers)),
          signal: AbortSignal.timeout(15_000),
        },
        this.opts.apiKey,
      );
      if (res.ok) {
        // error-logging: best-effort / absent-on-failure; caller handles the fallback value
        const body = (await res.json().catch(() => null)) as {
          outcome?: { kind?: unknown };
        } | null;
        handled = typeof body?.outcome?.kind === "string" && body.outcome.kind !== "none";
      }
    } catch (err) {
      logDebug(`[builderforce-relay] late-steer report failed: ${String(err)}`);
    }
    if (handled) return;
    for (const steer of steers) {
      void this.persistToolAudit({
        executionId,
        toolName: "steer.dropped",
        category: "message",
        args: { text: steer.text, reason },
        result:
          "This message arrived after the run's last turn and could not be handed back for a follow-up run; send it again as a follow-up.",
      });
    }
  }

  private async reportExecutionState(
    executionId: number,
    status: "running" | "completed" | "failed" | "cancelled",
    extra?: { result?: string; errorMessage?: string },
  ): Promise<void> {
    const base = normalizeBaseUrl(this.opts.baseUrl);
    const url = `${base}/api/agent-hosts/${this.opts.agentNodeId}/executions/${executionId}/state`;
    try {
      await fetchBuilderforce(
        url,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status, ...extra }),
          signal: AbortSignal.timeout(10_000),
        },
        this.opts.apiKey,
      );
      logDebug(`[builderforce-relay] execution ${executionId} → ${status}`);
    } catch (err) {
      logDebug(`[builderforce-relay] execution state report failed: ${String(err)}`);
    }
  }

  constructor(private readonly opts: BuilderforceRelayOptions) {
    const base = normalizeBaseUrl(opts.baseUrl)
      .replace(/^https:/, "wss:")
      .replace(/^http:/, "ws:");
    // API key is passed via Authorization header, not as a query param.
    // Query params appear in server access logs and CDN caches — headers are safer.
    // `gates` declares the wire level this build reads: compact `sideEffect` class gates (an older host is sent them spelled out per tool).
    this.upstreamWsUrl = `${base}/api/agent-hosts/${opts.agentNodeId}/upstream?gates=${SIDE_EFFECT_GATES_WIRE_LEVEL}`;
    this.heartbeatHttpUrl = `${normalizeBaseUrl(opts.baseUrl)}/api/agent-hosts/${opts.agentNodeId}/heartbeat`;
    this.assignmentContextUrl = `${normalizeBaseUrl(opts.baseUrl)}/api/agent-hosts/${opts.agentNodeId}/assignment-context`;
    this.gatewayWsUrl = opts.gatewayUrl ?? "ws://127.0.0.1:18789";
    this.toolAudit = createToolAuditPersister({
      url: `${normalizeBaseUrl(opts.baseUrl)}/api/agent-hosts/${opts.agentNodeId}/tool-audit`,
      apiKey: opts.apiKey,
      onError: (err) => logDebug(`[builderforce-relay] tool-audit persist failed: ${String(err)}`),
      // Live first: a frame the socket took is persisted by the relay DO.
      sendLive: (frame) => this.trySendToRelay(frame),
    });

    this.heartbeat = new RelayHeartbeat({
      heartbeatUrl: this.heartbeatHttpUrl,
      apiKey: opts.apiKey,
      workspaceDir: opts.workspaceDir,
    });
    this.logPoller = new RelayLogPoller(
      () => this.gatewayClient,
      (msg) => this.sendToRelay(msg),
      () => this.pendingExecutionId,
    );
    this.presencePoller = new RelayPresencePoller(
      () => this.gatewayClient,
      (msg) => this.sendToRelay(msg),
    );
  }

  /** Set remote dispatch options so result callbacks can be sent back to the originating agentNode. */
  setRemoteDispatchOptions(opts: RemoteDispatchOptions): void {
    this.remoteDispatchOpts = opts;
  }

  // ---------------------------------------------------------------------------
  // Remote context fetching (P4-2)
  // ---------------------------------------------------------------------------

  /**
   * Fetch the last-synced .builderforce/ files from a remote agentNode via Builderforce and
   * write them to `.builderforce/remote-context/<remoteAgentNodeId>/` in the local workspace.
   * Only writes files whose SHA-256 content hash has changed since the last fetch.
   */
  async fetchRemoteContext(remoteAgentNodeId: string): Promise<void> {
    if (!this.opts.workspaceDir) {
      return;
    }
    const base = normalizeBaseUrl(this.opts.baseUrl);
    const url = `${base}/api/agent-hosts/${encodeURIComponent(remoteAgentNodeId)}/context-bundle`;
    let bundle: { files: Array<{ path: string; content: string; sha256: string }> };
    try {
      const res = await fetchBuilderforce(
        url,
        {
          signal: AbortSignal.timeout(15_000),
        },
        this.opts.apiKey,
      );
      if (!res.ok) {
        logDebug(
          `[builderforce-relay] context-bundle for agentNode ${remoteAgentNodeId} failed: ${res.status}`,
        );
        return;
      }
      bundle = (await res.json()) as typeof bundle;
    } catch (err) {
      logDebug(`[builderforce-relay] fetchRemoteContext error: ${String(err)}`);
      return;
    }

    if (!Array.isArray(bundle.files) || bundle.files.length === 0) {
      return;
    }

    const targetDir = projectDirPath(this.opts.workspaceDir, "remote-context", remoteAgentNodeId);

    for (const file of bundle.files) {
      if (typeof file.path !== "string" || typeof file.content !== "string") {
        continue;
      }
      // Sanitize path: strip leading slashes and resolve relative dots
      const safeName = toPosixPath(file.path)
        .replace(/^[./]+/, "")
        .replace(/\.\.\//g, "");
      if (!safeName) {
        continue;
      }
      const destPath = path.join(targetDir, safeName);

      // Check existing SHA-256 before writing
      let existingSha: string | null = null;
      try {
        const existing = await fs.readFile(destPath, "utf-8");
        const digest = createHash("sha256").update(existing, "utf-8").digest("hex");
        existingSha = digest;
      } catch {
        // error-logging: file does not exist yet; existingSha stays undefined
      }

      if (existingSha === file.sha256) {
        continue; // unchanged
      }

      await fs.mkdir(path.dirname(destPath), { recursive: true });
      await fs.writeFile(destPath, file.content, "utf-8");
      logDebug(`[builderforce-relay] wrote remote context file: ${safeName}`);
    }
  }

  /** Start the relay service. Both WS connections retry on their own. */
  start(): void {
    if (this.closed) {
      return;
    }
    // Register the relay hook so workflow telemetry spans are forwarded as live
    // WebSocket events to browser clients (workflow.update, task.started, task.completed).
    setRelayHook((event, payload) => {
      this.sendToRelay({ type: "event", event, payload });
    });
    // Reclaim ticket workspaces orphaned by a previous crash/kill (a run that
    // never received task.finalize leaves its clone on disk). At startup nothing
    // is in flight, so no active dir needs protecting. Best-effort; never blocks startup.
    void sweepStaleTaskWorkspaces(this.opts.workspaceDir ?? process.cwd(), {
      activeTaskIds: [],
    })
      .then(({ removed }) => {
        if (removed.length) {
          logWarn(`[builderforce] swept ${removed.length} stale ticket workspace(s)`);
        }
      })
      .catch(logRejection("infra", "sweep stale task workspaces"));
    this.connectUpstream();
    this.connectLocalGateway();
    this.startRemoteResultTracking();
  }

  /** Gracefully shut down both connections. */
  stop(): void {
    this.closed = true;
    setRelayHook(null); // deregister so no dangling sends after stop
    this.heartbeat.clear();
    this.logPoller.clear();
    this.presencePoller.clear();
    this.ws?.close(1000, "stopped");
    this.ws = null;
    this.acpChannels?.closeAll();
    this.acpChannels = null;
    this.gatewayClient?.stop();
    this.gatewayClient = null;
    // Pending live chunks are dropped on stop, as before; the audit trail is not —
    // send what is queued, then stop its timers.
    this.remoteChunks.close();
    void this.toolAudit.flush({ final: true });
    this.toolAudit.close();
  }

  // ---------------------------------------------------------------------------
  // Remote result tracking — send task results back to the originating agentNode
  // ---------------------------------------------------------------------------

  private startRemoteResultTracking(): void {
    onAgentEvent((evt) => {
      if (this.closed) {
        return;
      }
      if (evt.stream !== "lifecycle") {
        return;
      }
      const phase = evt.data["phase"];
      if (phase !== "end" && phase !== "error") {
        return;
      }
      const sessionKey = evt.sessionKey ?? "";
      const correlation = this.pendingRemoteCorrelations.get(sessionKey);
      if (!correlation) {
        return;
      }
      // Send the session's last coalesced output first, so the result follows it.
      const chunksSent = this.remoteChunks.flush(sessionKey);
      this.pendingRemoteCorrelations.delete(sessionKey);
      const errorVal = evt.data["error"];
      const errorStr = typeof errorVal === "string" ? errorVal : "unknown error";
      const fallback =
        typeof evt.data["summary"] === "string"
          ? evt.data["summary"]
          : phase === "error"
            ? `Remote task failed: ${errorStr}`
            : `Remote task completed on agentNode ${this.opts.agentNodeId}`;
      const resultText = correlation.accumulated.trim() || fallback;
      void chunksSent.then(() => {
        if (this.remoteDispatchOpts) {
          void dispatchResultToRemoteAgentNode(
            this.remoteDispatchOpts,
            correlation.callbackAgentNodeId,
            correlation.correlationId,
            resultText,
          );
        }
      });
    });
  }

  /** Coalesce assistant output for a remote session and flush over HTTP. */
  private captureRemoteOutput(sessionKey: string, piece: string, replace = false): void {
    const corr = this.pendingRemoteCorrelations.get(sessionKey);
    if (!corr || !piece) {
      return;
    }
    if (replace) {
      if (corr.accumulated) {
        return;
      }
      corr.accumulated = piece;
    } else {
      corr.accumulated += piece;
    }
    this.remoteChunks.enqueue(sessionKey, {
      callbackAgentNodeId: corr.callbackAgentNodeId,
      correlationId: corr.correlationId,
      piece,
    });
  }

  // ---------------------------------------------------------------------------
  // Upstream WebSocket (builderForceAgents → AgentNodeRelayDO)
  // ---------------------------------------------------------------------------

  private connectUpstream(): void {
    if (this.closed) {
      return;
    }

    const ws = new WebSocket(this.upstreamWsUrl, {
      headers: builderforceAuthHeaders(this.opts.apiKey),
    });
    this.ws = ws;

    ws.on("open", () => {
      logWarn("[builderforce-relay] upstream connected");
      this.backoffMs = 1000;
      this.heartbeat.schedule();
      void this.syncAssignmentContext("ws-open");
    });

    ws.on("message", (raw) => {
      try {
        const rawText =
          typeof raw === "string"
            ? raw
            : raw instanceof Buffer
              ? raw.toString("utf-8")
              : Array.isArray(raw)
                ? Buffer.concat(raw).toString("utf-8")
                : raw instanceof ArrayBuffer
                  ? Buffer.from(new Uint8Array(raw)).toString("utf-8")
                  : "";
        const msg = JSON.parse(rawText) as Record<string, unknown>;
        this.handleRelayMessage(msg);
      } catch {
        // error-logging: malformed relay frame from the socket; drop it and keep the connection
      }
    });

    ws.on("close", () => {
      if (this.ws === ws) {
        this.ws = null;
        this.heartbeat.clear();
        // Subscriptions die with the socket; the browser re-subscribes on reconnect.
        // Leaving the pollers running kept hitting the gateway with nowhere to send.
        this.logPoller.clear();
        this.presencePoller.clear();
        logWarn("[builderforce-relay] upstream disconnected — reconnecting…");
        this.scheduleReconnect();
      }
    });

    ws.on("error", (err) => {
      logWarn(`[builderforce-relay] upstream error: ${String(err)}`);
      // "close" follows automatically
    });
  }

  /**
   * Handle messages forwarded from browser clients through AgentNodeRelayDO.
   * Translates Builderforce wire protocol → local gateway method calls.
   */
  private handleRelayMessage(msg: Record<string, unknown>): void {
    const type = typeof msg.type === "string" ? msg.type : "";

    switch (type) {
      case "relay_connected":
        logDebug("[builderforce-relay] relay acknowledged connection");
        break;

      case "ping":
        // Relay sends 30s pings to keep the upstream connection alive; no reply needed.
        break;

      case "chat": {
        const message = typeof msg.message === "string" ? msg.message : "";
        const session = typeof msg.session === "string" ? msg.session : "main";
        this.gatewayClient
          ?.request("chat.send", {
            sessionKey: session,
            message,
            idempotencyKey: randomUUID(),
          })
          .catch((err: unknown) => {
            logDebug(`[builderforce-relay] chat.send failed: ${String(err)}`);
          });
        break;
      }

      case "chat.abort":
        this.gatewayClient
          ?.request("chat.abort", {})
          .catch(logRejection("infra", "gateway chat.abort"));
        break;

      case "session.new":
        this.gatewayClient
          ?.request("chat.new", {})
          .catch(logRejection("infra", "gateway chat.new"));
        break;

      case "logs.subscribe":
        this.logPoller.start(true);
        break;

      case "presence.subscribe":
        this.presencePoller.start();
        break;

      case "rpc.call": {
        const requestId =
          typeof msg.requestId === "string" && msg.requestId.trim().length > 0
            ? msg.requestId
            : randomUUID();
        const method = typeof msg.method === "string" ? msg.method.trim() : "";
        const params =
          msg.params && typeof msg.params === "object" && !Array.isArray(msg.params)
            ? (msg.params as Record<string, unknown>)
            : {};

        if (!method) {
          this.sendToRelay({
            type: "rpc.error",
            requestId,
            method,
            error: "method required",
          });
          break;
        }

        this.gatewayClient
          ?.request(method, params)
          .then((result) => {
            this.sendToRelay({
              type: "rpc.result",
              requestId,
              method,
              result,
            });
          })
          .catch((err: unknown) => {
            this.sendToRelay({
              type: "rpc.error",
              requestId,
              method,
              error: String(err),
            });
          });
        break;
      }

      case ACP_RELAY_FRAME:
        this.acpChannels?.handleFrame(msg);
        break;

      case "host.egress.request": {
        // Builderforce asked this machine to make ONE outbound call, because the
        // provider refuses their cloud egress but not an ordinary client — which is
        // exactly what this runtime is. The destination allowlist, the https rule and
        // the response cap all live in `performHostEgress`; nothing here decides what
        // is reachable. Never awaited: another egress request (or any chat traffic)
        // must not queue behind a slow provider.
        const requestId = typeof msg.requestId === "string" ? msg.requestId : "";
        if (!requestId) {
          break;
        }
        void performHostEgress(
          {
            requestId,
            method: typeof msg.method === "string" ? msg.method : "POST",
            url: typeof msg.url === "string" ? msg.url : undefined,
            headers:
              msg.headers && typeof msg.headers === "object" && !Array.isArray(msg.headers)
                ? (msg.headers as Record<string, string>)
                : {},
            body: typeof msg.body === "string" ? msg.body : null,
          },
          {
            ...(this.opts.ollamaLocalOrigin
              ? { allowedLocalOrigin: this.opts.ollamaLocalOrigin }
              : {}),
            ...(this.opts.freetokenLocalOrigin
              ? { allowedFreetokenOrigin: this.opts.freetokenLocalOrigin }
              : {}),
          },
        ).then((frame) => {
          this.sendToRelay(frame);
        });
        break;
      }

      case "remote.task": {
        // Peer agentNode delegated a task to this agentNode — execute it as a chat message.
        const task = typeof msg.task === "string" ? msg.task : "";
        const fromAgentNodeId =
          typeof msg.fromAgentNodeId === "string" ? msg.fromAgentNodeId : "unknown";
        const correlationId = typeof msg.correlationId === "string" ? msg.correlationId : "";
        const callbackAgentNodeId =
          typeof msg.callbackAgentNodeId === "string" ? msg.callbackAgentNodeId : "";
        const callbackBaseUrl = typeof msg.callbackBaseUrl === "string" ? msg.callbackBaseUrl : "";
        if (!task) {
          break;
        }
        logDebug(
          `[builderforce-relay] remote task from agentNode ${fromAgentNodeId}: ${task.slice(0, 80)}…`,
        );
        // Track correlation so we can send result back when the session completes.
        const sessionKey = correlationId ? `remote-${correlationId}` : "main";
        if (correlationId && callbackAgentNodeId) {
          this.pendingRemoteCorrelations.set(sessionKey, {
            correlationId,
            callbackAgentNodeId,
            callbackBaseUrl,
            accumulated: "",
          });
        }
        this.gatewayClient
          ?.request("chat.send", {
            sessionKey,
            message: `[Remote task from agentNode ${fromAgentNodeId}]\n\n${task}`,
            idempotencyKey: `remote-${fromAgentNodeId}-${correlationId || Date.now()}`,
          })
          .catch((err: unknown) => {
            logDebug(`[builderforce-relay] remote.task dispatch failed: ${String(err)}`);
          });
        break;
      }

      case "remote.task.result":
      case "remote.result":
      case "remote.task.chunk":
      case "remote.result.chunk": {
        const parsed = parseRemoteCallbackFrame(msg);
        if (!parsed) {
          break;
        }
        if (parsed.kind === "chunk") {
          const delivered = pushRemoteResultChunk(parsed.correlationId, parsed.chunk);
          if (delivered && parsed.chunk) {
            this.sendToRelay({
              type: "chat.delta",
              delta: parsed.chunk,
              session: `remote-${parsed.correlationId}`,
            });
          }
          logDebug(
            `[builderforce-relay] remote.task.chunk ${parsed.correlationId}: ${delivered ? "delivered" : "no waiter"}`,
          );
          break;
        }
        const resolved = resolveRemoteResult(parsed.correlationId, parsed.result);
        logDebug(
          `[builderforce-relay] remote.task.result ${parsed.correlationId}: ${resolved ? "resolved" : "no pending callback"}`,
        );
        break;
      }

      case "task.assign":
      case "task.broadcast": {
        const taskRecord =
          msg.task && typeof msg.task === "object" ? (msg.task as Record<string, unknown>) : null;
        const title = typeof taskRecord?.title === "string" ? taskRecord.title.trim() : "";
        const description =
          typeof taskRecord?.description === "string" ? taskRecord.description.trim() : "";
        const executionId =
          typeof msg.executionId === "number" && Number.isFinite(msg.executionId)
            ? msg.executionId
            : undefined;
        const taskId =
          typeof msg.taskId === "number" && Number.isFinite(msg.taskId) ? msg.taskId : undefined;

        // Extract artifact assignments from the dispatch payload
        const rawArtifacts =
          msg.artifacts && typeof msg.artifacts === "object"
            ? (msg.artifacts as Record<string, unknown>)
            : undefined;
        const artifacts = rawArtifacts
          ? {
              skills: Array.isArray(rawArtifacts.skills)
                ? (rawArtifacts.skills as string[])
                : undefined,
              personas: Array.isArray(rawArtifacts.personas)
                ? (rawArtifacts.personas as string[])
                : undefined,
              content: Array.isArray(rawArtifacts.content)
                ? (rawArtifacts.content as string[])
                : undefined,
            }
          : undefined;

        if (!title && !description) {
          logWarn(`[builderforce] received ${type} without task content`);
          break;
        }

        // One engine — the current version. Any legacy `engine` on the message is
        // ignored (resolveEngine maps everything to the current runner).
        const engine = typeof msg.engine === "string" ? msg.engine : CURRENT_ENGINE_ID;
        let model: string | undefined;
        let policyGates: PolicyGate[] = [];
        try {
          const p =
            typeof msg.payload === "string"
              ? (JSON.parse(msg.payload) as { model?: unknown; policyGates?: unknown })
              : null;
          if (p && typeof p.model === "string" && p.model.trim()) model = p.model.trim();
          // Governance gates ride the same payload string the cloud surfaces read, so
          // a self-hosted run enforces the SAME compiled policy (parsed identically).
          if (p) policyGates = coercePolicyGates(p.policyGates);
        } catch {
          // error-logging: payload not JSON; use the engine default model and no gates
        }

        // Repo coords (for cloning into the ticket workspace) + executing agent
        // label (for change traceability) are resolved by the API.
        const repoRaw =
          msg.repo && typeof msg.repo === "object" ? (msg.repo as Record<string, unknown>) : null;
        const repo =
          repoRaw && typeof repoRaw.repoId === "string"
            ? {
                repoId: repoRaw.repoId,
                defaultBranch:
                  typeof repoRaw.defaultBranch === "string" ? repoRaw.defaultBranch : null,
              }
            : undefined;
        const agentLabel = typeof msg.agentLabel === "string" ? msg.agentLabel : undefined;

        logWarn(
          `[builderforce] received ${type}${taskId != null ? ` task=${taskId}` : ""}${executionId != null ? ` execution=${executionId}` : ""} engine=${engine}`,
        );

        this.dispatchTaskFromRelay({
          sourceType: type,
          title: title || "Assigned task",
          description: description || undefined,
          executionId,
          taskId,
          artifacts,
          engine,
          model,
          repo,
          agentLabel,
          ...(policyGates.length ? { policyGates } : {}),
        });
        void this.syncAssignmentContext(type);
        break;
      }

      case "execution.message": {
        // Steering: a user sent a follow-up direction to a running execution
        // from the portal. Push it into the live V2 run's streaming input so the
        // run takes it as the next user turn mid-run. The API already persisted
        // the message (`execution_messages`); this is delivery only.
        const executionId =
          typeof msg.executionId === "number" && Number.isFinite(msg.executionId)
            ? msg.executionId
            : undefined;
        const channel = executionId != null ? this.v2Steering.get(executionId) : undefined;
        const steer = lateSteerFromFrame(msg);
        const accepted = channel ? channel.push(msg.text, steer?.messageId) : false;
        if (accepted) break;
        // Not delivered — the run's last turn had already returned (its input stream is
        // closed), or this host holds no live run for the execution. Operator decision
        // 2026-09-12: spend the tokens. The steer goes back to the API, which starts a
        // follow-up run on the same branch (relay-late-steers.ts). A finishing run's steer
        // is HELD until that run has reported its terminal state; with no run here it
        // goes back at once (if the run is live elsewhere, the API re-queues it there).
        if (executionId == null || !steer) break;
        if (this.lateSteers.hold(executionId, steer)) {
          logWarn(
            `[builderforce] steer for execution ${executionId} arrived after the run's last turn — it will continue as a follow-up run`,
          );
          break;
        }
        logWarn(
          `[builderforce] steer for execution ${executionId} has no live V2 run on this host — handing it back for a follow-up run`,
        );
        void this.reportLateSteers(executionId, "no_live_run", [steer]);
        break;
      }

      case "execution.cancel": {
        // The user cancelled a running execution from the portal. Halt the work:
        // abort the in-flight ticket run (if any) and abort the live V1 chat
        // session, so cancel actually stops token spend instead of only flipping
        // the DB status.
        const executionId =
          typeof msg.executionId === "number" && Number.isFinite(msg.executionId)
            ? msg.executionId
            : undefined;
        logWarn(`[builderforce] cancel execution ${executionId ?? "?"}`);
        if (executionId != null) {
          const ctrl = this.v2Aborts.get(executionId);
          if (ctrl) {
            try {
              ctrl.abort();
            } catch {
              // error-logging: controller already aborted; abort is idempotent
            }
          }
        }
        // V1 (pi) runs out of the live `main` session — abort the current turn.
        // The API already set the row to CANCELLED (terminal) before relaying
        // this frame, so we don't report state back — just stop the work.
        this.gatewayClient
          ?.request("chat.abort", {})
          .catch(logRejection("infra", "gateway chat.abort"));
        break;
      }

      case "task.finalize": {
        // Task marked Done → commit the shared ticket workspace to a branch,
        // push it, and open a PR.
        const finalizeTaskId =
          typeof msg.taskId === "number" && Number.isFinite(msg.taskId) ? msg.taskId : undefined;
        if (finalizeTaskId == null) break;
        const repoRaw =
          msg.repo && typeof msg.repo === "object" ? (msg.repo as Record<string, unknown>) : null;
        void this.finalizeTask({
          taskId: finalizeTaskId,
          title: typeof msg.title === "string" ? msg.title : undefined,
          repoId: repoRaw && typeof repoRaw.repoId === "string" ? repoRaw.repoId : undefined,
          defaultBranch:
            repoRaw && typeof repoRaw.defaultBranch === "string" ? repoRaw.defaultBranch : null,
        });
        break;
      }

      case "agent_dispatch": {
        // Swimlane coding dispatch: clone the bound repo through the host
        // git-proxy, run the embedded agent against it, push, open a PR, and
        // report the terminal result so the SwimlaneCoordinator advances.
        const dispatchId = typeof msg.dispatchId === "string" ? msg.dispatchId : "";
        if (!dispatchId) {
          logWarn("[builderforce] agent_dispatch without dispatchId");
          break;
        }
        logWarn(`[builderforce] received agent_dispatch dispatch=${dispatchId}`);
        void this.handleAgentDispatch(dispatchId);
        break;
      }

      case "approval.decision": {
        // A human resolved a pending request in the portal: approved/rejected an
        // action, or answered a question/feedback request with free text.
        const approvalId = typeof msg.approvalId === "string" ? msg.approvalId : "";
        const decision = typeof msg.status === "string" ? msg.status : "";
        const responseText = typeof msg.responseText === "string" ? msg.responseText : undefined;
        if (
          approvalId &&
          (decision === "approved" || decision === "rejected" || decision === "answered")
        ) {
          logWarn(`[builderforce-relay] approval.decision ${approvalId}: ${decision}`);
          resolveApproval(approvalId, decision, responseText);
        }
        break;
      }

      default:
        break;
    }
  }

  /** Send a raw message to all browser clients via the relay. */
  private sendToRelay(msg: unknown): void {
    this.trySendToRelay(msg);
  }

  /** {@link sendToRelay}, saying whether the socket took the frame. */
  private trySendToRelay(msg: unknown): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch (err) {
      logDebug(`[builderforce-relay] relay send failed: ${String(err)}`);
      return false;
    }
  }

  // Heartbeat, log polling, and presence polling are handled by focused helpers:
  // RelayHeartbeat, RelayLogPoller, RelayPresencePoller (builderforce-relay-helpers.ts)

  private scheduleReconnect(): void {
    if (this.closed) {
      return;
    }
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, 30_000);
    setTimeout(() => this.connectUpstream(), delay).unref();
  }

  // ---------------------------------------------------------------------------
  // Local Gateway Client (local agent events → relay → browsers)
  // ---------------------------------------------------------------------------

  private connectLocalGateway(): void {
    const opts: GatewayClientOptions = {
      url: this.gatewayWsUrl,
      onEvent: (evt) => {
        this.acpChannels?.handleGatewayEvent(evt);
        this.handleGatewayEvent(evt);
      },
      onHelloOk: () => this.acpChannels?.handleGatewayReconnect(),
      onClose: (code, reason) => this.acpChannels?.handleGatewayDisconnect(`${code}: ${reason}`),
      onConnectError: (err) => {
        logDebug(`[builderforce-relay] local gateway connect error: ${String(err)}`);
      },
    };
    const gw = new GatewayClient(opts);
    this.gatewayClient = gw;
    // Browsers have no host working directory, so prompts are not prefixed with one.
    this.acpChannels = new AcpRelayChannels({
      gateway: gw,
      send: (frame) => this.sendToRelay(frame),
      opts: { prefixCwd: false },
    });
    // GatewayClient has its own backoff reconnect — start it independently of upstream.
    gw.start();
  }

  /**
   * Translate local gateway "chat" EventFrames → Builderforce browser protocol,
   * then broadcast to all connected browser clients via the upstream WS.
   */
  private handleGatewayEvent(evt: EventFrame): void {
    if (evt.event !== "chat") {
      return;
    }

    const p = evt.payload as
      | {
          type?: string;
          sessionKey?: string;
          text?: string;
          role?: string;
          delta?: string;
          toolCallId?: string;
          toolName?: string;
          toolInput?: string;
          toolResult?: string;
        }
      | null
      | undefined;

    const legacy = evt.payload as
      | {
          sessionKey?: string;
          state?: string;
          message?: unknown;
          errorMessage?: string;
        }
      | null
      | undefined;

    if (!p) {
      return;
    }

    if (legacy && typeof legacy.state === "string") {
      const session = legacy.sessionKey ?? "main";
      if (legacy.state === "final") {
        const text = extractChatText(legacy.message);
        const role = extractChatRole(legacy.message);
        if (text) {
          this.sendToRelay({
            type: "chat.message",
            role,
            text,
            session,
          });
        }
        // A coding dispatch waiting on this session handles its own terminal
        // reporting (commit/push/PR/dispatch-result) — don't double-report.
        if (resolveCodingSession(session, { ok: true, text })) {
          return;
        }
        // Report execution completed to Builderforce if one is pending.
        if (this.pendingExecutionId != null) {
          const eid = this.pendingExecutionId;
          this.pendingExecutionId = null;
          void this.reportExecutionState(eid, "completed", { result: text || undefined });
        }
        return;
      }
      if (legacy.state === "error") {
        const text = legacy.errorMessage?.trim();
        if (text) {
          this.sendToRelay({
            type: "chat.message",
            role: "assistant",
            text: `[error] ${text}`,
            session,
          });
        }
        // A coding dispatch waiting on this session reports its own failure.
        if (resolveCodingSession(session, { ok: false, text: text ?? "agent error" })) {
          return;
        }
        // Report execution failed to Builderforce if one is pending.
        if (this.pendingExecutionId != null) {
          const eid = this.pendingExecutionId;
          this.pendingExecutionId = null;
          void this.reportExecutionState(eid, "failed", { errorMessage: text || undefined });
        }
        return;
      }
    }

    switch (p.type) {
      case "delta": {
        const session = p.sessionKey ?? "main";
        const delta = p.delta ?? "";
        this.sendToRelay({
          type: "chat.delta",
          delta,
          session,
        });
        this.captureRemoteOutput(session, delta);
        break;
      }
      case "message": {
        const session = p.sessionKey ?? "main";
        const text = p.text ?? "";
        this.sendToRelay({
          type: "chat.message",
          role: p.role ?? "assistant",
          text,
          session,
        });
        this.captureRemoteOutput(session, text, true);
        break;
      }
      case "tool_use":
        this.sendToRelay({
          type: "tool.start",
          toolCallId: p.toolCallId,
          toolName: p.toolName,
          toolInput: p.toolInput,
          session: p.sessionKey ?? "main",
        });
        break;
      case "tool_result":
        this.sendToRelay({
          type: "tool.result",
          toolCallId: p.toolCallId,
          toolResult: p.toolResult,
          session: p.sessionKey ?? "main",
        });
        break;
      case "abort":
        this.sendToRelay({ type: "chat.abort", session: p.sessionKey ?? "main" });
        break;
      default:
        break;
    }
  }

  // Heartbeat → delegated to this.heartbeat (RelayHeartbeat in builderforce-relay-helpers.ts)

  private async syncAssignmentContext(reason: string): Promise<void> {
    if (!this.opts.workspaceDir) {
      return;
    }
    try {
      const response = await fetchBuilderforce(
        this.assignmentContextUrl,
        {
          method: "GET",
          signal: AbortSignal.timeout(10_000),
        },
        this.opts.apiKey,
      );
      if (!response.ok) {
        logDebug(`[builderforce-relay] assignment-context ${reason} failed: ${response.status}`);
        return;
      }
      const assignmentContext = (await response.json()) as AssignmentContextResponse;
      const context = await loadProjectContext(this.opts.workspaceDir);
      if (!context) {
        return;
      }

      const machineProfile = buildLocalMachineProfile({
        workspaceDirectory: this.opts.workspaceDir,
        rootInstallDirectory: process.cwd(),
        gatewayPort: 18789,
        tunnelUrl: process.env.BUILDERFORCE_AGENTS_PUBLIC_TUNNEL_URL,
        tunnelStatus: process.env.BUILDERFORCE_AGENTS_PUBLIC_TUNNEL_URL ? "connected" : "none",
      });

      const builderforce = mergeBuilderforceContext({
        existing: context.builderforce,
        assignmentContext,
        fallback: { instanceId: this.opts.agentNodeId, url: this.opts.baseUrl },
        machineProfile,
      });

      await updateProjectContextFields(this.opts.workspaceDir, { builderforce });
    } catch (err) {
      logDebug(`[builderforce-relay] assignment-context ${reason} failed: ${String(err)}`);
    }
  }
}

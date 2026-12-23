import fs from "node:fs/promises";
import path from "node:path";
import {
  buildKnowledgeMemoryEntry as buildSharedKnowledgeMemoryEntry,
  deriveActivitySummary,
  KNOWLEDGE_DIRS,
  type RunKnowledgeLog,
  type RunKnowledgeRecorder,
  toolCallPaths,
} from "@builderforce/agent-tools";
import { fetchBuilderforce, DEFAULT_BUILDERFORCE_API_URL } from "./builderforce-http.js";

/**
 * Should this host contribute PRE-DIFFED weight deltas rather than raw run text?
 *
 * Read per call rather than captured at construction so an operator can flip it on a
 * long-lived host without a restart. Off unless explicitly enabled: the delta path
 * downloads the project's `.evermind` base and runs a training fit locally, which is a
 * clear win on a capable on-prem box and a clear loss on a small one — so it is the
 * operator's call, not a default imposed on every host.
 */
function deltaPathEnabled(): boolean {
  const raw = (process.env["BUILDERFORCE_EVERMIND_DELTA"] ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}
import { appendKnowledgeMemory } from "../builderforce/project-context.js";
import { logDebug, logCaughtError } from "../logger.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";
import { getAgentRunContext, onAgentEvent } from "./agent-events.js";
import type { TeamMemoryEntry } from "./api-contract.js";
import {
  syncBuilderForceAgentsDirectory,
  type SyncBuilderForceAgentsDirParams,
} from "./builderforce-directory-sync.js";
import { upgradeKnowledgeWorkspace } from "./knowledge-workspace-upgrade.js";
import { registerKnowledgeLoop, registerTeamMemoryContextBuilder } from "./memory-bridge.js";
import { contributeProjectEvermindFromDelta } from "./project-evermind-delta.js";
import {
  contributeProjectEvermindFromText,
  type ProjectEvermindSyncConfig,
} from "./project-evermind-sync.js";
import { pushProjectFact, recallSharedProjectFacts } from "./project-facts-sync.js";
import {
  isRunKnowledgeFedByLoop,
  releaseRunKnowledge,
  runKnowledgeFor,
} from "./run-knowledge-registry.js";
import {
  checkResultFromToolEvent,
  commitRunOutcomeMemory,
  recordOnPremVerify,
  type OnPremVerifyEvent,
  type RecordedCheckResult,
} from "./run-outcome-memory.js";
import { getSsmMemoryService } from "./ssm-memory-service.js";

/**
 * The activity heuristic and the note format both live in
 * `@builderforce/agent-tools` `knowledge-notes` now, so the VS Code extension can append
 * notes to the SAME `.builderforce/memory` tree in the SAME shape. Re-exported here
 * because `deriveActivitySummary` is part of this module's existing public surface.
 */
export { deriveActivitySummary } from "@builderforce/agent-tools";

/** Path a tool event named, from the payload or the start-phase args. */
function pathFromToolEvent(
  data: Record<string, unknown>,
  pendingArgs?: Record<string, unknown> | null,
): string | null {
  if (typeof data["path"] === "string" && data["path"].trim()) {
    return data["path"];
  }
  const args =
    data["args"] && typeof data["args"] === "object" && !Array.isArray(data["args"])
      ? (data["args"] as Record<string, unknown>)
      : (pendingArgs ?? null);
  // The shared extraction (`path` / `file_path` / `filePath` …) the policy gates use.
  return args ? (toolCallPaths(args)[0] ?? null) : null;
}

export type KnowledgeLoopOptions = {
  workspaceDir: string;
  apiKey?: string | null;
  baseUrl?: string;
  agentNodeId?: string | null;
  projectId?: number;
  /**
   * Observes record-only verify events. Production posts them to the timeline;
   * a test injects a recorder here. A throw is swallowed — it must not fail
   * the finished run.
   */
  verifyRecorder?: (event: OnPremVerifyEvent) => void;
};

type RunAccumulator = {
  sessionKey: string;
  /** What the run did and read — THE run's record, the one the native agent loop's
   *  per-turn brief reads too (`run-knowledge-registry.ts`). */
  knowledge: RunKnowledgeRecorder;
  /** The native agent loop feeds {@link knowledge} itself, so events must not. Read once,
   *  when the run is first seen: the loop claims the record before its first call. */
  fedByLoop: boolean;
  /** Check results the tool loop already finished. Never a shell we started. */
  checkResults?: RecordedCheckResult[];
  /** Args from the start phase, so a result event can recover `command`. */
  pendingArgs?: Map<string, Record<string, unknown>>;
  /**
   * Every tool call that returned, FAILED ones included. The recorder keeps successes
   * only (a note must not claim a failed write); the verify record needs the failures
   * too — a check that ran and errored still ran.
   */
  invokedTools: string[];
};

/**
 * The dated activity note for one finished run.
 *
 * A thin adapter over the SHARED note format: this surface's accumulator carries extra
 * fields (the initiating prompt, used by the Evermind teacher) that the note does not
 * render, so the MAPPING lives here while the FORMAT lives in one place both surfaces
 * read. Two surfaces writing differently-shaped notes into one `.builderforce/memory`
 * tree is exactly what stops the knowledge loop compounding.
 */
export function buildKnowledgeMemoryEntry(params: {
  sessionKey: string;
  ts: string;
  /** Only the run's record is rendered; the verify state is not part of the note. */
  acc?: Pick<RunAccumulator, "knowledge">;
}): string | null {
  return buildSharedKnowledgeMemoryEntry({
    sessionKey: params.sessionKey,
    ts: params.ts,
    // The recorder carries the run's own prompt, which is what makes the note describe
    // THIS run instead of a fixed template.
    activity: params.acc?.knowledge.activity,
  });
}

/**
 * Listens for agent run completions and writes a timestamped activity entry to
 * .builderforce/memory/session/YYYY-MM-DD.md, then syncs .builderforce/ to Builderforce if credentials
 * are configured.
 */
export class KnowledgeLoopService {
  // Serialize the upgrade and local writes. A caller removing the workspace can await stop().
  private workspaceReady: Promise<void> = Promise.resolve();
  private readonly runs = new Map<string, RunAccumulator>();
  private unsub: (() => void) | null = null;

  constructor(private readonly opts: KnowledgeLoopOptions) {}

  /** Start listening for agent events. Safe to call once. */
  start(): void {
    if (this.unsub) {
      return;
    }
    // Bring this workspace's `.builderforce/` up to the published layout (manifest.json) before
    // anything writes to it. Best-effort for the loop (a failed upgrade must not stop it) but REPORTED.
    this.workspaceReady = this.workspaceReady.then(() => upgradeKnowledgeWorkspace(this.opts.workspaceDir));
    // Register with the memory bridge mediator so SsmMemoryService can access
    // team memory without creating a circular dependency.
    registerKnowledgeLoop(this);
    registerTeamMemoryContextBuilder(async () => {
      const entries = await this.pullTeamMemory(5);
      const typed = entries as Array<{
        summary?: string;
        agentNodeId?: string;
        timestamp?: string;
      }>;
      if (!typed || typed.length === 0) {
        return "";
      }
      const lines = ["[Team Memory Context]"];
      for (const entry of typed) {
        const who = entry.agentNodeId ? `agentNode:${entry.agentNodeId}` : "unknown";
        const when = entry.timestamp ? ` (${entry.timestamp.slice(0, 10)})` : "";
        lines.push(`- [${who}${when}] ${entry.summary ?? ""}`);
      }
      lines.push("[End Team Memory Context]");
      // SHARED project facts — durable beliefs any surface (VS Code / cloud / prior
      // on-prem run) wrote for this project, so on-prem recall sees them too.
      const cfg = this.projectEvermindConfig();
      if (cfg) {
        const facts = await recallSharedProjectFacts(cfg, undefined, 6);
        if (facts.length > 0) {
          lines.push("[Project memory — durable facts recalled for this project]");
          for (const f of facts) lines.push(`- ${f.content}`);
        }
      }
      return lines.join("\n") + "\n";
    });
    this.unsub = onAgentEvent((evt) => {
      if (!this.unsub) {
        return; // stopped
      }

      if (evt.stream === "tool") {
        this.accumulate(evt.runId, evt.sessionKey ?? "unknown", evt.data);
      }

      if (
        evt.stream === "lifecycle" &&
        typeof evt.data["phase"] === "string" &&
        (evt.data["phase"] === "end" || evt.data["phase"] === "error")
      ) {
        void this.onRunComplete(evt.runId, evt.sessionKey ?? "unknown");
      }
    });
    logDebug("[knowledge-loop] started");
  }

  /**
   * Consolidate a finished run's record into its code map and write it to the shared
   * project facts store — the ONE run-end map commit for this host. Event-fed runs reach
   * it from {@link onRunComplete}; a run whose loop keeps its own record under `root`
   * calls it directly (a run driven by the one agent hands over what the agent already
   * consolidated: {@link commitConsolidated}). Fire-and-forget; no-op without project
   * credentials or a map worth keeping.
   */
  commitCodeMap(knowledge: Pick<RunKnowledgeLog, "consolidate">, root: string): void {
    if (!this.projectEvermindConfig()) return;
    this.commitConsolidated(knowledge.consolidate({ root }));
  }

  /**
   * Write a run-end memory the AGENT already consolidated (`policy/memory`, handed to the
   * host through `RunStore.commitMemory`) to the same shared facts store. A consolidation
   * with no code map (`{ key, content }`) has nothing for this store.
   */
  commitConsolidated(consolidated: unknown): void {
    const factsCfg = this.projectEvermindConfig();
    if (!factsCfg || !consolidated || typeof consolidated !== "object") return;
    const { key, content } = consolidated as { key?: unknown; content?: unknown };
    if (typeof key === "string" && typeof content === "string")
      void pushProjectFact(factsCfg, key, content);
  }

  /** Stop listening and clear accumulated state. */
  async stop(): Promise<void> {
    if (this.unsub) {
      this.unsub();
      this.unsub = null;
    }
    this.runs.clear();
    await this.workspaceReady;
    // Persist any pending SSM adaptation so the learning loop survives shutdown.
    const ssmSvc = getSsmMemoryService();
    if (ssmSvc) {
      await ssmSvc.flush().catch((err) => {
        logDebug(`[ssm-memory] flush on stop failed: ${String(err)}`);
      });
    }
    logDebug("[knowledge-loop] stopped");
  }

  // ---------------------------------------------------------------------------

  private accumulate(runId: string, sessionKey: string, data: Record<string, unknown>): void {
    if (!this.runs.has(runId)) {
      // Capture the initiating prompt NOW (during the run) — the run context is still
      // registered here; by onRunComplete it may already be cleared.
      // The recorder holds it, so the note, the code map and the project-Evermind
      // teacher (task → answer) all read the one copy. It is THE run's record
      // (`run-knowledge-registry.ts`): the same one the native agent loop's brief reads.
      const knowledge = runKnowledgeFor(runId, getAgentRunContext(runId)?.prompt);
      this.runs.set(runId, {
        sessionKey,
        knowledge,
        fedByLoop: isRunKnowledgeFedByLoop(runId),
        checkResults: [],
        pendingArgs: new Map(),
        invokedTools: [],
      });
    }
    const acc = this.runs.get(runId)!;
    acc.checkResults ??= [];
    acc.pendingArgs ??= new Map();
    // The embedded tool loop emits `name` (and `toolName` on some older
    // payloads). Read both, or a real check never reaches the verify record.
    const rawName = data["name"] ?? data["toolName"];
    const toolName = typeof rawName === "string" && rawName.trim() ? rawName.trim() : null;
    const toolCallId = typeof data["toolCallId"] === "string" ? data["toolCallId"] : null;
    if (data["phase"] === "start" && toolCallId) {
      const args = data["args"];
      if (args && typeof args === "object" && !Array.isArray(args)) {
        acc.pendingArgs.set(toolCallId, args as Record<string, unknown>);
      }
    }
    const pending = toolCallId ? acc.pendingArgs.get(toolCallId) : undefined;
    const check = checkResultFromToolEvent(data, pending ?? null);
    if (check) {
      acc.checkResults.push(check);
      if (toolCallId) {
        acc.pendingArgs.delete(toolCallId);
      }
    }
    // Recorded ONCE per call, on its result, and only when it succeeded: a note (or
    // code map) claiming a file was written when the write threw grounds every later
    // run on a lie, and counting the start event too would double every read. A run on
    // the native agent loop is recorded by that loop, with the kernel's own arguments —
    // recording its events here too would count every call twice.
    if (toolName && data["phase"] === "result") {
      acc.invokedTools.push(toolName);
      if (data["isError"] !== true && !acc.fedByLoop) {
        // The call's own arguments, so a search is recorded by what it looked for.
        const filePath = pathFromToolEvent(data, pending ?? null);
        acc.knowledge.record(toolName, filePath ? { ...pending, path: filePath } : pending);
      }
      if (toolCallId) acc.pendingArgs.delete(toolCallId);
    }
  }

  private async onRunComplete(runId: string, sessionKey: string): Promise<void> {
    const acc = this.runs.get(runId);
    this.runs.delete(runId);
    releaseRunKnowledge(runId);

    // Compute once; reused for both the memory file (via buildKnowledgeMemoryEntry) and the SSM layer.
    const activity = acc?.knowledge.activity;
    const created = [...new Set(activity?.created ?? [])];
    const edited = [...new Set(activity?.edited ?? [])];
    const tools = [...new Set(activity?.tools ?? [])];
    const invoked = [...new Set(acc?.invokedTools ?? [])];
    const results = acc?.checkResults ?? [];
    const writtenPaths = [...created, ...edited];
    const summary = deriveActivitySummary({ created, edited, tools, prompt: activity?.prompt });

    // Record-only verify, before any await. A thrown recorder is swallowed
    // inside recordOnPremVerify; the outer catch is the run boundary so a
    // bug in the selection cannot reject this finished run either.
    try {
      recordOnPremVerify({ writtenPaths, toolNames: invoked, results }, (event) => {
        try {
          this.opts.verifyRecorder?.(event);
        } catch (err) {
          logDebug(`[knowledge-loop] verify recorder threw: ${String(err)}`);
        }
        this.emitVerifyTimeline(runId, sessionKey, event);
      });
    } catch (err) {
      logDebug(`[knowledge-loop] verify record failed: ${String(err)}`);
    }

    const ts = new Date().toISOString();
    const entry = buildKnowledgeMemoryEntry({ ts, sessionKey, acc });
    if (!entry && results.length === 0) {
      return;
    }

    if (entry) {
      this.workspaceReady = this.workspaceReady
        .then(() => appendKnowledgeMemory(this.opts.workspaceDir, entry))
        .catch((err) => {
          logDebug(`[knowledge-loop] failed to write memory entry: ${String(err)}`);
        });
      await this.workspaceReady;
    }

    // The on-prem mirror of the cloud run's memory commit: write this run's
    // OUTCOME into the SAME governed store a cloud run commits to, under the
    // same `run-outcome:<scope>:<id>` key, so the next run on this project — here
    // or in the cloud — can recall what this one did. Deliberately NOT inside the
    // SSM block below: the semantic layer being unavailable must not decide
    // whether a run's outcome is durable. Fire-and-forget, like every other
    // write here, so it can neither fail nor delay the finished run. The body is
    // `summary` (the cloud twin's own default) rather than the local `entry`
    // block — a run-outcome fact states what happened, and the structured
    // markdown is already durable in the workspace memory file.
    void commitRunOutcomeMemory(this.projectEvermindConfig(), {
      summary,
      writtenPaths,
      // Record-only verify: results the tool loop already finished. No shell
      // is started. verify_started is emitted only when one of those results
      // is in hand (see recordOnPremVerify). A check that did not run is not
      // invented.
      toolNames: invoked,
      results,
      runId,
    });

    // The code map of what this run read and changed, into the SAME shared facts store
    // the editor and the cloud engine write theirs to, so the next run on this area —
    // on any surface — opens those files first instead of searching for them.
    // The workspace root: the native file tools take absolute paths as readily as relative.
    if (acc) this.commitCodeMap(acc.knowledge, this.opts.workspaceDir);

    if (!entry) {
      return;
    }

    // Feed the SSM hippocampus layer — non-fatal.
    // remember() stores the concise summary for fast semantic recall; learn()
    // adapts the model on the full structured activity record (the same text
    // written to the memory file), a far richer training signal than the label.
    const ssmSvc = getSsmMemoryService();
    if (ssmSvc) {
      if (summary) {
        try {
          await ssmSvc.remember(runId, summary, {
            tags: ["activity"],
            importance: 0.6,
          });
        } catch (err) {
          logDebug(`[ssm-memory] remember() failed: ${String(err)}`);
        }
        try {
          // `entry` is the structured markdown block (Created/Edited/Tools/Summary);
          // it is non-null here because a non-empty summary implies meaningful content.
          await ssmSvc.learn((entry ?? summary).trim());
        } catch (err) {
          logDebug(`[ssm-memory] learn() failed: ${String(err)}`);
        }
        // Write-through belief layer (Evermind Write-Through Cognition). The
        // remember()/learn() calls above are the append-only ACTIVITY EVENT LOG
        // (events legitimately accumulate — they don't supersede). On top of it
        // we record a per-FILE state belief keyed by a STABLE subject
        // (`file:<path>`), so the latest change to a file SUPERSEDES the prior
        // note instead of piling up alongside it — the exact drift a
        // reconcile-free model exists to eliminate. commitFact routes through
        // EvermindCognition (Canonicalize → Recall incumbent → Evaluate →
        // Reconcile supersede|augment|confirm|reject → write-through + recall
        // invalidation) and degrades to a plain keyed put on older packages.
        for (const { file, action } of [
          ...created.map((file) => ({ file, action: "created" as const })),
          ...edited.map((file) => ({ file, action: "edited" as const })),
        ]) {
          try {
            const factContent = `${file} was ${action} — ${summary}`;
            await ssmSvc.commitFact(`file:${file}`, factContent, {
              tags: ["file-state"],
              importance: 0.55,
            });
            // Mirror the belief to the SHARED project store so cloud/editor runs
            // recall it too (best-effort — the local commit is the source of truth).
            const cfg = this.projectEvermindConfig();
            if (cfg) void pushProjectFact(cfg, `file:${file}`, factContent);
          } catch (err) {
            logDebug(`[ssm-memory] commitFact() failed for ${file}: ${String(err)}`);
          }
        }
        // Push to team mesh (P4-5) — fire-and-forget
        void this.pushMemoryToMesh(runId, summary, ["activity"]);
      }
    }

    // Contribute a WEIGHT DELTA to the project's shared Evermind (concurrent
    // learning): adapt the project model on this run's activity and push the diff
    // to the coordinator. Fire-and-forget + fully guarded — a no-op unless the
    // runtime is configured to reach a seeded, connected project model.
    void this.contributeToProjectEvermind(
      (entry ?? summary ?? "").trim(),
      activity?.prompt,
      created.length + edited.length > 0,
    );

    await this.syncIfConfigured();
  }

  /**
   * Best-effort timeline post for a verify event that already has a result
   * behind it. No live frame (the tool loop did not emit this), so it goes to
   * the same tool-audit door the relay persists to. Never awaited, never
   * thrown — a bookkeeping failure must not delay the finished run.
   * `verify_completed` is not a tool name this posts.
   */
  private emitVerifyTimeline(runId: string, sessionKey: string, event: OnPremVerifyEvent): void {
    try {
      const { apiKey, baseUrl, agentNodeId } = this.opts;
      if (!apiKey || !agentNodeId) {
        return;
      }
      const url = `${normalizeBaseUrl(baseUrl ?? DEFAULT_BUILDERFORCE_API_URL)}/api/agent-hosts/${agentNodeId}/tool-audit`;
      const body =
        "type" in event
          ? {
              runId,
              sessionKey,
              toolName: "run_policy",
              category: "policy",
              args: { event: "verify_started" },
              result: "run entered the verify phase (surface on-prem)",
              ts: new Date().toISOString(),
            }
          : {
              runId,
              sessionKey,
              toolName: "in_run_verify" as const,
              category: "tool" as const,
              args: event.detail,
              result: event.result,
              ts: new Date().toISOString(),
            };
      void fetchBuilderforce(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        },
        apiKey,
      ).catch((err) => {
        logDebug(`[knowledge-loop] verify timeline post failed: ${String(err)}`);
      });
    } catch (err) {
      logDebug(`[knowledge-loop] verify timeline post failed: ${String(err)}`);
    }
  }

  /** Build project-Evermind sync config from the loop's gateway opts (reuses the
   *  same Bearer + X-AgentHost-Id auth `pushMemoryToMesh` uses). Null unless a
   *  gateway key, numeric host id, and project id are all present. Public: the ONE
   *  on-prem project link — the knowledge host (`onPremKnowledge.ts`) reads it too. */
  projectEvermindConfig(): ProjectEvermindSyncConfig | null {
    const { apiKey, baseUrl, agentNodeId, projectId } = this.opts;
    const hostId = Number(agentNodeId);
    if (!apiKey || !Number.isInteger(hostId) || hostId <= 0 || !projectId) return null;
    return {
      gatewayUrl: baseUrl ?? DEFAULT_BUILDERFORCE_API_URL,
      apiKey,
      agentHostId: hostId,
      projectId: Number(projectId),
      deltaPath: deltaPathEnabled(),
    };
  }

  /** Adapt-and-push a project-Evermind contribution (best-effort, non-fatal). The
   *  `prompt` (the run's ticket) lets the coordinator's teacher distil (task → answer).
   *  `producedChanges` weights the contribution by run quality: a run that actually
   *  created/edited files teaches harder than a no-op one (0.7 vs 0.4), replacing the
   *  old raw-text-length weight. */
  private async contributeToProjectEvermind(
    text: string,
    prompt?: string,
    producedChanges = false,
  ): Promise<void> {
    const cfg = this.projectEvermindConfig();
    if (!cfg || text.length < 20) return;
    try {
      const weight = producedChanges ? 0.7 : 0.4;
      // Two doors, one decision, made here: with the delta path enabled this host does
      // the training fit itself and pushes only the weight diff (and falls back to the
      // text door on its own if it can't); otherwise it posts the text and the
      // coordinator fits it in its merge alarm.
      const res = cfg.deltaPath
        ? await contributeProjectEvermindFromDelta(cfg, text, prompt, weight)
        : await contributeProjectEvermindFromText(cfg, text, prompt, weight);
      if (res.ok) logDebug(`[project-evermind] contributed (base v${res.version})`);
      else logDebug(`[project-evermind] skipped: ${res.reason}`);
    } catch (err) {
      logDebug(`[project-evermind] contribution error: ${String(err)}`);
    }
  }

  private async syncIfConfigured(): Promise<void> {
    const { apiKey, baseUrl, agentNodeId, workspaceDir, projectId } = this.opts;
    if (!apiKey || !agentNodeId) {
      return;
    }
    const syncParams: SyncBuilderForceAgentsDirParams = {
      workspaceDir,
      apiKey,
      baseUrl: baseUrl ?? DEFAULT_BUILDERFORCE_API_URL,
      agentNodeId,
      projectId,
    };
    try {
      await syncBuilderForceAgentsDirectory(syncParams);
      logDebug("[knowledge-loop] .builderforce/ synced to Builderforce");
    } catch (err) {
      logDebug(`[knowledge-loop] sync failed: ${String(err)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // P4-5: Cross-agentNode memory mesh
  // ---------------------------------------------------------------------------

  /**
   * Push an activity summary to the Builderforce team memory mesh.
   * Fire-and-forget — errors are logged but never surfaced to the caller.
   */
  async pushMemoryToMesh(runId: string, summary: string, tags?: string[]): Promise<void> {
    const { apiKey, baseUrl, agentNodeId } = this.opts;
    if (!apiKey || !agentNodeId) {
      return;
    }
    const url = `${normalizeBaseUrl(baseUrl ?? DEFAULT_BUILDERFORCE_API_URL)}/api/teams/memory`;
    const payload = {
      agentNodeId,
      runId,
      summary,
      tags: tags ?? [],
      timestamp: new Date().toISOString(),
    };
    try {
      await fetchBuilderforce(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-AgentHost-Id": String(agentNodeId),
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10_000),
        },
        apiKey,
      );
      logDebug(`[knowledge-loop] pushed memory to mesh: ${summary.slice(0, 60)}`);
    } catch (err) {
      logDebug(`[knowledge-loop] pushMemoryToMesh failed: ${String(err)}`);
    }
  }

  /**
   * Pull recent team memory entries from Builderforce.
   * Caches results in `.builderforce/memory/session/team-memory.json` (TTL: 5 minutes).
   * Returns an empty array on error.
   */
  async pullTeamMemory(limit = 20): Promise<TeamMemoryEntry[]> {
    const { apiKey, baseUrl, workspaceDir } = this.opts;
    // The directory name comes from the SHARED constant, never a literal. It was spelled
    // ".builderForceAgents" here while every other path in this file resolves
    // ".builderforce" — on a case-sensitive filesystem that is a SECOND, invisible cache
    // directory that never hits and never expires, so team memory was re-fetched on every
    // call on Linux/macOS and cached correctly only on Windows.
    const cacheFile = path.join(
      workspaceDir,
      KNOWLEDGE_DIRS.root,
      KNOWLEDGE_DIRS.memory,
      "team-memory.json",
    );
    const TTL_MS = 5 * 60 * 1000;

    // Check cache first
    try {
      const raw = await fs.readFile(cacheFile, "utf-8");
      const cached = JSON.parse(raw) as { ts: number; entries: TeamMemoryEntry[] };
      if (Date.now() - cached.ts < TTL_MS) {
        return cached.entries;
      }
    } catch {
      // error-logging: cache miss or parse error — proceed to fetch
    }

    if (!apiKey) {
      return [];
    }
    const url = `${normalizeBaseUrl(baseUrl ?? DEFAULT_BUILDERFORCE_API_URL)}/api/teams/memory?limit=${limit}`;
    try {
      const res = await fetchBuilderforce(
        url,
        {
          signal: AbortSignal.timeout(10_000),
        },
        apiKey,
      );
      if (!res.ok) {
        logDebug(`[knowledge-loop] pullTeamMemory HTTP ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { entries: TeamMemoryEntry[] };
      const entries = Array.isArray(data.entries) ? data.entries : [];

      // Write cache
      try {
        await fs.mkdir(path.dirname(cacheFile), { recursive: true });
        await fs.writeFile(cacheFile, JSON.stringify({ ts: Date.now(), entries }), "utf-8");
      } catch (err) {
        logCaughtError("infra", err, "debug", "knowledge cache write");
      }

      return entries;
    } catch (err) {
      logDebug(`[knowledge-loop] pullTeamMemory failed: ${String(err)}`);
      return [];
    }
  }
}

// ── Gateway-level singleton accessor (used by SsmMemoryService for P4-5) ──────

let _knowledgeLoopInstance: KnowledgeLoopService | null = null;

/** Called by the gateway startup to register the singleton. */
export function setKnowledgeLoopService(svc: KnowledgeLoopService): void {
  _knowledgeLoopInstance = svc;
}

/** Returns the gateway-level KnowledgeLoopService singleton, or null. */
export function getKnowledgeLoopService(): KnowledgeLoopService | null {
  return _knowledgeLoopInstance;
}

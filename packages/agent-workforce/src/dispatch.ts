/**
 * Dispatch: WHEN an assignment becomes a run. The queue, the concurrency limit, the runs' start, settle and cancel, and what a
 * budget stop does to them. The ledger is the authority (`spend.ts`): nothing is accepted, queued or started once it is spent or
 * suspended. A budget stop drains the queue and nothing more: a run already working is NEVER aborted by it (its call in flight
 * completes and is charged: that money is spent); it stops at its next turn, when the ledger refuses the turn's reservation for
 * good. A turn refused only because OTHER runs' in-flight holds take what is left is not a stop: the run's kernel waits for room
 * and goes on in the same transcript (`SpendMeter.waitForRoom`), so dispatch never re-queues a run.
 * Only a person's cancel (`cancelAgent`, `stop`) aborts a call in flight; the kernel then charges the hold that call placed as an
 * estimate (the provider may still bill it), so this module never decides what becomes of a hold.
 *
 * The workforce hands it the late-bound pieces (`spend`, `host`: each is built with a port that points back here).
 */
import type { createEnvAgentHost } from "@builderforce/agent-env";
import type { TurnSize } from "@builderforce/agent-run";
import { clipText } from "@builderforce/spend-contract";
import type { AgentConversationPort } from "./conversation.js";
import type { EventLog } from "./events.js";
import type { WorkforceAgent } from "./org.js";
import { stoppedMessage } from "./budgetMessages.js";
import type { Spend } from "./spend.js";
import type { Assignment, AssignmentStatus, WorkforceLimits } from "./types.js";

export interface DispatchDeps {
  log: EventLog;
  limits: Required<WorkforceLimits>;
  agents: ReadonlyMap<string, WorkforceAgent>;
  assignments: Assignment[];
  correlation: { environmentId: string; runtimeId: string };
  nextId(prefix: string): string;
  /** The ledger (built after this, with `onSuspend` pointing here). */
  spend(): Spend;
  /** The kernel host (built after this, with its spend port pointing here). */
  host(): Pick<ReturnType<typeof createEnvAgentHost>, "start" | "settled" | "cancel">;
  checkpoint(): Promise<void>;
  /** The size of an agent's first turn given its whole prompt (what the ledger admits it on); absent ⇒ the typical turn. */
  sizeOf?(agent: WorkforceAgent, prompt: string): TurnSize | undefined;
  /** Durable conversations: each assignment's task and outcome are recorded, and a restored conversation precedes an agent's first run. */
  conversation?: AgentConversationPort;
}

/** The task a run is handed: who it is, who asked, what for. */
function taskText(agent: WorkforceAgent, assignment: Assignment): string {
  return `You are the ${agent.role} agent "${agent.id}". Task from ${assignment.by}${assignment.eventId ? ` (event ${assignment.eventId})` : ""}:\n${assignment.task}`;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function createDispatch(deps: DispatchDeps) {
  const { log, limits, agents, assignments } = deps;
  const queue: Assignment[] = [];
  const idleWaiters = new Set<() => void>();
  /** Assignments a person cancelled, and why: the kernel settles a cancelled run as failed. */
  const cancelled = new Map<string, string>();
  const running = new Map<string, Assignment>();
  let stopped = false;
  /** Queued assignments refused for budget HELD by running turns (not for a stop): each waits, in its place, until room is made (`room`). */
  const waiting = new Set<string>();
  /** The assignment whose run `host.start` is creating right now (see `bindRun`). */
  let binding: Assignment | undefined;

  function settleAssignment(assignment: Assignment, status: AssignmentStatus, output?: string, error?: string): void {
    assignment.status = status;
    if (output !== undefined) assignment.output = clipText(output, 2_000);
    if (error !== undefined) assignment.error = clipText(error);
    if (output || error) deps.conversation?.record(assignment.agentId, { role: "assistant", content: output || `(${status}) ${error ?? ""}`.trim() });
    log.emit({ type: "run.settled", agentId: assignment.agentId, runId: assignment.runId ?? assignment.id, outcome: status, ...(output ? { output: clipText(output) } : {}), ...(error ? { error: clipText(error) } : {}) });
  }

  /** Something that could not be done is said, never dropped: the event is in the log every view reads. */
  function reportError(where: "cancel" | "checkpoint", error: unknown, agentId?: string): void {
    log.emit({ type: "runtime.error", where, reason: clipText(messageOf(error)), ...(agentId ? { agentId } : {}) });
  }

  const cancelRun = (assignment: Assignment, reason: string) => {
    cancelled.set(assignment.id, reason);
    return deps.host().cancel(assignment.runId!).catch((error: unknown) => reportError("cancel", error, assignment.agentId));
  };

  /** Settle every queued assignment as cancelled, saying why (a budget stop and a stop of the workforce both end the queue). */
  function drainQueue(reason: string): void {
    waiting.clear();
    for (const assignment of queue.splice(0)) settleAssignment(assignment, "cancelled", undefined, reason);
  }

  /** The agent's first turn as the ledger sizes it (its prompt and its declared reply), so admission and the run's own first reservation agree. */
  const sizeOf = (assignment: Assignment, prompt: string) => deps.sizeOf?.(agents.get(assignment.agentId)!, prompt);
  /** The run's prompt: only the task (the agent's brief is its persona, which the host's `firstTurnSize` and the run both add). */
  const promptOf = (assignment: Assignment): string => taskText(agents.get(assignment.agentId)!, assignment);
  /** The prompt the run is started with: the task, after the agent's restored conversation (handed over once per agent). */
  const startPrompt = (assignment: Assignment): string => `${deps.conversation?.prelude(assignment.agentId) ?? ""}${promptOf(assignment)}`;

  function notifyIdle(): void {
    if (running.size === 0 && queue.length === 0) for (const waiter of [...idleWaiters]) waiter();
  }

  async function startRun(assignment: Assignment): Promise<void> {
    const spend = deps.spend();
    const host = deps.host();
    running.set(assignment.id, assignment);
    assignment.status = "running";
    try {
      // The run's meter is made inside `host.start`, synchronously, and `bindRun` gives the assignment its run id there: no event
      // of the run can reach the ledger before the assignment can name the run (the hold its turn placed is settled by that id).
      binding = assignment;
      let started: ReturnType<typeof host.start>;
      try {
        started = host.start(assignment.agentId, {
          // Only the task: the agent's identity is its system persona, which the host builds from its declaration.
          task: startPrompt(assignment),
          correlation: { ...deps.correlation, correlationId: assignment.id },
        });
      } finally {
        binding = undefined;
      }
      const { runId } = await started;
      assignment.runId = runId;
      deps.conversation?.record(assignment.agentId, { role: "user", content: assignment.task });
      log.emit({ type: "task.assigned", agentId: assignment.agentId, runId, task: clipText(assignment.task), by: assignment.by, ...(assignment.eventId ? { eventId: assignment.eventId } : {}) });
      // The workforce owns the assignment summary and event log. Nothing reopens this host run.
      const outcome = await host.settled(runId, { consume: true });
      // A run the ledger contained (what is settled cannot pay its next turn, or a stop came between turns) did not finish its task. A
      // run that only waits on OTHER runs' holds is not contained: its kernel waits for room and carries on in the same transcript.
      const contained = spend.wasRefused(runId);
      if (outcome.kind === "finished" && !contained) settleAssignment(assignment, "finished", outcome.output);
      else if (outcome.kind === "finished") settleAssignment(assignment, "cancelled", outcome.output, stoppedMessage(spend));
      else if (cancelled.has(assignment.id)) settleAssignment(assignment, "cancelled", undefined, cancelled.get(assignment.id));
      else settleAssignment(assignment, "failed", undefined, outcome.kind === "failed" ? outcome.reason : outcome.kind === "yielded" ? "The run used its step budget." : "The run paused for a person.");
    } catch (error) {
      settleAssignment(assignment, "failed", undefined, messageOf(error));
    } finally {
      running.delete(assignment.id);
      cancelled.delete(assignment.id);
      // The kernel owns what becomes of a hold (it forfeits one whose request an abort cut off, and releases the rest as the run
      // ends); this only makes sure none outlives its run, and forgets the run's refusal now it has been read.
      const runId = assignment.runId;
      if (runId) {
        spend.releaseRun(runId);
        spend.forgetRun(runId);
      }
      // A run ended: whatever it held is back, so what waited on held budget tries again.
      waiting.clear();
      await deps.checkpoint().catch((error: unknown) => reportError("checkpoint", error, assignment.agentId));
      pump();
      notifyIdle();
    }
  }

  /**
   * Start what can start, in FIFO order among what fits. Each queued assignment is admitted on the size of its own first turn
   * (`sizeOf`): one the ledger cannot pay because running turns HOLD what is left waits in its place (a later one that does fit
   * goes ahead of it); one whose own first turn is bigger than ALL that is left is cancelled by itself, saying so, while the others
   * go on (it never stops the workforce); one the ledger cannot pay because it is spent or stopped is cancelled, saying why.
   */
  function pump(immediate?: { assignment: Assignment; size: TurnSize }): void {
    const spend = deps.spend();
    for (const assignment of [...queue]) {
      if (stopped || spend.suspended() || running.size >= limits.concurrentRuns) return;
      if (!queue.includes(assignment) || waiting.has(assignment.id)) continue;
      const verdict = spend.admission(agents.get(assignment.agentId)!, {
        // The ledger only reads size when a cap applies. Queued work is sized afresh after a wait.
        get size() { return immediate?.assignment === assignment ? immediate.size : sizeOf(assignment, promptOf(assignment)); },
      });
      if (verdict === "held") {
        waiting.add(assignment.id);
        continue;
      }
      if (verdict !== "admit") {
        // Admission may itself have raised the stop, which drained the queue (this assignment included).
        if (!queue.includes(assignment)) continue;
        queue.splice(queue.indexOf(assignment), 1);
        settleAssignment(assignment, "cancelled", undefined, stoppedMessage(spend));
        continue;
      }
      queue.splice(queue.indexOf(assignment), 1);
      void startRun(assignment);
    }
  }

  function assign(agentId: string, task: string, by = "host", options: { eventId?: string; depth?: number } = {}): { ok: true; assignmentId: string } | { ok: false; error: string } {
    const spend = deps.spend();
    const agent = agents.get(agentId);
    if (!agent) return { ok: false, error: `No agent "${agentId}" in this workforce.` };
    if (stopped) return { ok: false, error: "The workforce is stopped." };
    // Spent, suspended, or left with less than one turn's hold: refused (and, in the last case, the stop is raised and surfaced).
    // Work may QUEUE while running turns hold part of what is left (they free it); the run's own start judges it net of them.
    const draft: Assignment = { id: "", agentId, task: task.trim(), by, depth: options.depth ?? 0, status: "queued", ...(options.eventId ? { eventId: options.eventId } : {}) };
    let measured: TurnSize | undefined;
    const verdict = spend.admission(agent, {
      netOfHolds: false,
      get size() { return measured ??= sizeOf(draft, promptOf(draft)); },
    });
    if (verdict !== "admit") return { ok: false, error: stoppedMessage(spend) };
    if (assignments.length >= limits.assignments) return { ok: false, error: `This session reached its limit of ${limits.assignments} assignments.` };
    const assignment: Assignment = { ...draft, id: deps.nextId("task") };
    assignments.push(assignment);
    queue.push(assignment);
    // Reuse only within the same synchronous admission, before any other assignment can run.
    pump(queue.length === 1 && measured ? { assignment, size: measured } : undefined);
    return { ok: true, assignmentId: assignment.id };
  }

  return {
    assign,
    /** Called from the host's spend port, inside `host.start`: the run now has an id the assignment being started can carry. */
    bindRun(runId: string): void {
      if (binding) binding.runId = runId;
    },
    /** The ledger stopped: the queue is cancelled, saying why. A run already working is left to finish its call in flight (it is charged), and stops at its next turn. */
    onSuspend(reason: string): void {
      drainQueue(reason);
    },
    /** A cap was raised and the stop lifted: start what can start. */
    resume(): void {
      waiting.clear();
      pump();
    },
    /** A hold was released or settled (or a cap raised): work that waited on held budget may try again. */
    room(): void {
      if (waiting.size === 0) return;
      waiting.clear();
      pump();
    },
    /** Cancel one agent's queued and running work (a person pressing Cancel on its station); true when anything was cancelled. */
    cancelAgent(agentId: string, reason: string): boolean {
      let cancelledAny = false;
      for (const queued of queue.filter((entry) => entry.agentId === agentId)) {
        queue.splice(queue.indexOf(queued), 1);
        waiting.delete(queued.id);
        settleAssignment(queued, "cancelled", undefined, reason);
        cancelledAny = true;
      }
      for (const assignment of running.values()) {
        if (assignment.agentId !== agentId || assignment.status !== "running" || !assignment.runId) continue;
        void cancelRun(assignment, reason);
        cancelledAny = true;
      }
      return cancelledAny;
    },
    isStopped: () => stopped,
    /** The workforce is stopping: nothing new starts. */
    markStopped(): void {
      stopped = true;
    },
    /** Drain the queue and cancel every running run, then resolve once the kernel has been told. */
    async cancelAll(reason: string): Promise<void> {
      drainQueue(reason);
      await Promise.all([...running.values()].filter((assignment) => assignment.status === "running" && assignment.runId).map((assignment) => cancelRun(assignment, reason)));
    },
    settleAssignment,
    activeAssignment: (id: string) => running.get(id),
    queued: () => queue.length,
    /** Resolves once nothing runs and nothing is queued. */
    idle: () =>
      new Promise<void>((resolve) => {
        if (running.size === 0 && queue.length === 0) return resolve();
        const done = () => {
          idleWaiters.delete(done);
          resolve();
        };
        idleWaiters.add(done);
      }),
  };
}

export type Dispatch = ReturnType<typeof createDispatch>;

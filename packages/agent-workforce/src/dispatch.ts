/**
 * Dispatch: WHEN an assignment becomes a run. The queue, the concurrency limit, the runs' start, settle and cancel, and what a
 * budget stop does to them. The ledger is the authority (`spend.ts`): nothing is accepted, queued or started once it is spent or
 * suspended. A budget stop drains the queue and nothing more: a run already working is NEVER aborted by it (its call in flight
 * completes and is charged: that money is spent); it stops at its next turn, when the ledger refuses the turn's reservation.
 * Only a person's cancel (`cancelAgent`, `stop`) aborts a call in flight, and the hold that call placed is then charged as an
 * estimate (`forfeitRun`), because the provider may still bill it.
 *
 * The workforce hands it the late-bound pieces (`spend`, `host`: each is built with a port that points back here).
 */
import type { createEnvAgentHost, EnvAgentDeclaration } from "@builderforce/agent-env";
import { clip, type EventLog } from "./events.js";
import type { WorkforceAgent } from "./org.js";
import { stoppedMessage } from "./budgetMessages.js";
import type { Spend } from "./spend.js";
import type { Assignment, AssignmentStatus, WorkforceLimits } from "./types.js";

export interface DispatchDeps {
  log: EventLog;
  limits: Required<WorkforceLimits>;
  agents: ReadonlyMap<string, WorkforceAgent>;
  assignments: Assignment[];
  declarations: ReadonlyMap<string, EnvAgentDeclaration>;
  correlation: { environmentId: string; runtimeId: string };
  nextId(prefix: string): string;
  /** The ledger (built after this, with `onSuspend` pointing here). */
  spend(): Spend;
  /** The kernel host (built after this, with its spend port pointing here). */
  host(): Pick<ReturnType<typeof createEnvAgentHost>, "start" | "settled" | "cancel">;
  checkpoint(): Promise<void>;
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
  /** The assignments whose run has a model request out right now (a turn begun, its answer not yet back). */
  const inFlight = new Set<string>();
  let running = 0;
  let stopped = false;
  /** The assignment whose run `host.start` is creating right now (see `bindRun`). */
  let binding: Assignment | undefined;

  function settleAssignment(assignment: Assignment, status: AssignmentStatus, output?: string, error?: string): void {
    assignment.status = status;
    if (output !== undefined) assignment.output = clip(output, 2_000);
    if (error !== undefined) assignment.error = clip(error);
    log.emit({ type: "run.settled", agentId: assignment.agentId, runId: assignment.runId ?? assignment.id, outcome: status, ...(output ? { output: clip(output) } : {}), ...(error ? { error: clip(error) } : {}) });
  }

  /** Something that could not be done is said, never dropped: the event is in the log every view reads. */
  function reportError(where: "cancel" | "checkpoint", error: unknown, agentId?: string): void {
    log.emit({ type: "runtime.error", where, reason: clip(messageOf(error)), ...(agentId ? { agentId } : {}) });
  }

  const cancelRun = (assignment: Assignment, reason: string) => {
    cancelled.set(assignment.id, reason);
    return deps.host().cancel(assignment.runId!).catch((error: unknown) => reportError("cancel", error, assignment.agentId));
  };

  /** Settle every queued assignment as cancelled, saying why (a budget stop and a stop of the workforce both end the queue). */
  function drainQueue(reason: string): void {
    for (const assignment of queue.splice(0)) settleAssignment(assignment, "cancelled", undefined, reason);
  }

  function notifyIdle(): void {
    if (running === 0 && queue.length === 0) for (const waiter of [...idleWaiters]) waiter();
  }

  async function startRun(assignment: Assignment): Promise<void> {
    const spend = deps.spend();
    const host = deps.host();
    running += 1;
    assignment.status = "running";
    try {
      // No run starts once the ledger is spent or suspended, or when what is left (net of what running turns hold) cannot pay one
      // turn: the assignment is cancelled saying why (never "finished"), the last check before the kernel.
      if (!spend.admit(agents.get(assignment.agentId)!)) {
        const reason = stoppedMessage(spend);
        cancelled.set(assignment.id, reason);
        settleAssignment(assignment, "cancelled", undefined, reason);
        return;
      }
      const declaration = deps.declarations.get(assignment.agentId);
      // The run's meter is made inside `host.start`, synchronously, and `bindRun` gives the assignment its run id there: no event
      // of the run can reach the ledger before the assignment can name the run (the hold its turn placed is settled by that id).
      binding = assignment;
      let started: ReturnType<typeof host.start>;
      try {
        started = host.start(assignment.agentId, {
          task: [declaration?.instructions, taskText(agents.get(assignment.agentId)!, assignment)].filter(Boolean).join("\n\n"),
          correlation: { ...deps.correlation, correlationId: assignment.id },
        });
      } finally {
        binding = undefined;
      }
      const { runId } = await started;
      assignment.runId = runId;
      log.emit({ type: "task.assigned", agentId: assignment.agentId, runId, task: clip(assignment.task), by: assignment.by, ...(assignment.eventId ? { eventId: assignment.eventId } : {}) });
      // A cancel that came while the run was starting is applied now, before its first turn can be paid for.
      if (cancelled.has(assignment.id)) void cancelRun(assignment, cancelled.get(assignment.id)!);
      const outcome = await host.settled(runId);
      if (outcome.kind === "finished" && !spend.wasRefused(runId)) settleAssignment(assignment, "finished", outcome.output);
      // A run the ledger contained (the shared budget could not pay its next turn, or a stop came between turns) did not finish its task.
      else if (outcome.kind === "finished") settleAssignment(assignment, "cancelled", outcome.output, stoppedMessage(spend));
      else if (cancelled.has(assignment.id)) settleAssignment(assignment, "cancelled", undefined, cancelled.get(assignment.id));
      else settleAssignment(assignment, "failed", undefined, outcome.kind === "failed" ? outcome.reason : outcome.kind === "yielded" ? "The run used its step budget." : "The run paused for a person.");
    } catch (error) {
      settleAssignment(assignment, "failed", undefined, messageOf(error));
    } finally {
      running -= 1;
      // A turn that was never charged must not keep holding part of the budget: a person's cancel that aborted a call in flight (a
      // turn begun, its answer not yet back) may still be billed by the provider, so its hold is charged as an estimate; any other
      // end never asked its model, and the hold goes back.
      if (assignment.runId) {
        if (cancelled.has(assignment.id) && inFlight.has(assignment.id)) spend.forfeitRun(assignment.runId);
        else spend.releaseRun(assignment.runId);
      }
      inFlight.delete(assignment.id);
      await deps.checkpoint().catch((error: unknown) => reportError("checkpoint", error, assignment.agentId));
      pump();
      notifyIdle();
    }
  }

  function pump(): void {
    const spend = deps.spend();
    while (!stopped && !spend.suspended() && running < limits.concurrentRuns && queue.length > 0) void startRun(queue.shift()!);
  }

  function assign(agentId: string, task: string, by = "host", options: { eventId?: string; depth?: number } = {}): { ok: true; assignmentId: string } | { ok: false; error: string } {
    const spend = deps.spend();
    const agent = agents.get(agentId);
    if (!agent) return { ok: false, error: `No agent "${agentId}" in this workforce.` };
    if (stopped) return { ok: false, error: "The workforce is stopped." };
    // Spent, suspended, or left with less than one turn's hold: refused (and, in the last case, the stop is raised and surfaced).
    // Work may QUEUE while running turns hold part of what is left (they free it); the run's own start judges it net of them.
    if (!spend.admit(agent, { netOfHolds: false })) return { ok: false, error: stoppedMessage(spend) };
    if (assignments.length >= limits.assignments) return { ok: false, error: `This session reached its limit of ${limits.assignments} assignments.` };
    const assignment: Assignment = { id: deps.nextId("task"), agentId, task: task.trim(), by, depth: options.depth ?? 0, status: "queued", ...(options.eventId ? { eventId: options.eventId } : {}) };
    assignments.push(assignment);
    queue.push(assignment);
    pump();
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
    resume: pump,
    /** A run's turn began (`open`) or its answer came back: whether its model request is out, which decides what a cancel does with the hold. */
    turn(assignment: Assignment, open: boolean): void {
      if (open) inFlight.add(assignment.id);
      else inFlight.delete(assignment.id);
    },
    /** Cancel one agent's queued and running work (a person pressing Cancel on its station); true when anything was cancelled. */
    cancelAgent(agentId: string, reason: string): boolean {
      let cancelledAny = false;
      for (const queued of queue.filter((entry) => entry.agentId === agentId)) {
        queue.splice(queue.indexOf(queued), 1);
        settleAssignment(queued, "cancelled", undefined, reason);
        cancelledAny = true;
      }
      for (const assignment of assignments) {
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
      await Promise.all(assignments.filter((assignment) => assignment.status === "running" && assignment.runId).map((assignment) => cancelRun(assignment, reason)));
    },
    settleAssignment,
    queued: () => queue.length,
    /** Resolves once nothing runs and nothing is queued. */
    idle: () =>
      new Promise<void>((resolve) => {
        if (running === 0 && queue.length === 0) return resolve();
        const done = () => {
          idleWaiters.delete(done);
          resolve();
        };
        idleWaiters.add(done);
      }),
  };
}

export type Dispatch = ReturnType<typeof createDispatch>;

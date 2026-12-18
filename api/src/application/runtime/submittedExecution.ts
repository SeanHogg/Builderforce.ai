/**
 * The shapes a dispatched run is handed around in — the ticket row a run executes for and the
 * freshly submitted execution — plus the one accessor for the payload the run was stored with.
 * Free of any dispatch logic so the dispatchers, follow-up runs and steering can share them
 * without importing each other.
 */

export type ExecutionTaskRow = {
  id: number;
  title: string;
  description: string | null;
  assignedAgentHostId: number | null;
  /** ide_agents.id of the cloud agent assigned to this ticket (the swimlane's
   *  agent). The authoritative cloud-agent identity for an "Auto" run when the
   *  caller doesn't pin one in the payload. */
  assignedAgentRef: string | null;
  /** users.id of the human who OWNS this ticket, if any. The swimlane agent that
   *  executes a stage must not seize ownership from an existing assignee (human or
   *  agent) — used to decide whether a run may claim an otherwise-unowned ticket. */
  assignedUserId: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  projectId: number;
  /** HOST-G015: `tasks.write_paths`, when the loader selected it (the dispatcher does).
   *  Absent = not loaded; `startDispatchedExecution` then reads it itself. */
  writePaths?: unknown;
};

/** Minimal structural shape of a domain Execution returned by RuntimeService. */
export type SubmittedExecution = { id: number; status: string; toPlain(): unknown };

/**
 * The payload the run was stored with. `RuntimeService.submit` is the ONE place governance gates are resolved and stamped
 * onto it, so every consumer of a submitted run (the host frame, the cloud runner, the row rewrites) starts from this, never
 * from the caller's original string, which has no gates.
 */
export function storedPayloadOf(execution: SubmittedExecution, fallback: string | undefined): string | undefined {
  const stored = (execution.toPlain() as { payload?: string | null } | null)?.payload;
  return typeof stored === 'string' && stored.length > 0 ? stored : fallback;
}

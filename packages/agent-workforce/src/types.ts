/**
 * The workforce's own shapes that the dispatcher (`dispatch.ts`) and the workforce (`workforce.ts`) both speak. They live here so
 * neither of the two has to import the other.
 */

export type AssignmentStatus = "queued" | "running" | "finished" | "failed" | "cancelled";

export interface Assignment {
  /** The workforce's id for it; the kernel's run id once it started. */
  id: string;
  runId?: string;
  agentId: string;
  task: string;
  by: string;
  eventId?: string;
  /** How many events deep in a chain it was assigned (0: by a person or the host). */
  depth: number;
  status: AssignmentStatus;
  output?: string;
  error?: string;
}

/** What a task that is picked up again (a recovered checkpoint's: its run did not survive the reload) is told. */
export const RESUMED_NOTE = "\n\nThis task was interrupted and is resumed. Actions already taken are in the audit trail and the knowledge base; an identical action is not repeated.";

export interface WorkforceLimits {
  /** Runs at once. Default 2. */
  concurrentRuns?: number;
  /** Assignments in one session, a runaway guard. Default 60. */
  assignments?: number;
  /** Events deep a chain may go. Default 4. */
  eventDepth?: number;
  /** How long an approval waits before it counts as declined. Default 30 minutes. */
  approvalTimeoutMs?: number;
}

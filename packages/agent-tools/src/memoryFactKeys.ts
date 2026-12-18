import { CONSOLIDATED_KEY_PREFIX } from "@seanhogg/builderforce-memory/working";

/** Reserved namespaces for durable facts written by platform features. */
export const MEMORY_FACT_PREFIX = {
  codemap: CONSOLIDATED_KEY_PREFIX,
  importedMemory: "imported-memory:",
  runOutcome: "run-outcome:",
  team: "team:",
  incidentLearning: "incident-learning:",
  executionFailure: "execution-failure:",
} as const;

/** Bounded, trimmed id segment of a fact key (an empty id never makes a key). */
function keyId(id: string | number, max: number): string {
  return String(id).trim().slice(0, max);
}

/**
 * The ONE key of a VERIFIED run outcome learning (MEM-07). Keyed by the logical run id
 * alone — never the attempt — so a retried or re-delivered completion lands on the same
 * fact instead of adding a second learning. Null when the run id is empty.
 */
export function verifiedOutcomeMemoryKey(runId: string | number): string | null {
  const id = keyId(runId, 96);
  return id ? `${MEMORY_FACT_PREFIX.runOutcome}verified:${id}` : null;
}

/**
 * The ONE key of an incident learning (MEM-08), deduplicated by the incident id: a
 * replayed close finds the same key and queues nothing new. Bounded to the learning
 * review queue's `fact_key` width (120). Null when the id is empty.
 */
export function incidentLearningMemoryKey(incidentId: string): string | null {
  const id = keyId(incidentId, 96);
  return id ? `${MEMORY_FACT_PREFIX.incidentLearning}${id}` : null;
}

/**
 * The ONE key of an execution-failure learning (MEM-08), deduplicated by the FAILED
 * execution's id: a replayed remediation finds the same key and queues nothing new.
 * Null when the id is empty.
 */
export function executionFailureLearningMemoryKey(failedExecutionId: string | number): string | null {
  const id = keyId(failedExecutionId, 96);
  return id ? `${MEMORY_FACT_PREFIX.executionFailure}${id}` : null;
}

/**
 * The fact-key prefixes a producer OTHER than a text learn queues into the Evermind learning
 * review queue. The queue's partial unique index (migration 1420), the run sweep's tombstone
 * rule and the replay check all key off this ONE list.
 */
export const LEARNING_PRODUCER_KEY_PREFIXES = [
  MEMORY_FACT_PREFIX.incidentLearning,
  MEMORY_FACT_PREFIX.executionFailure,
] as const;

/** A learning's retention policy: its name and how long the published fact lives. */
export interface LearningRetention {
  policy: string;
  days: number;
}

/**
 * THE retention table of published learnings, by key namespace. A verified outcome is kept
 * as long as the run-outcome evidence it cites (two years); an incident lesson likewise; an
 * execution-failure lesson is tactical and lapses after one year. A key outside these
 * namespaces (a text learn) has no retention: it lives until it is retired.
 */
export const LEARNING_RETENTION: Readonly<Record<"runOutcome" | "incidentLearning" | "executionFailure", LearningRetention>> = {
  runOutcome: { policy: "run-outcome", days: 730 },
  incidentLearning: { policy: "incident-learning", days: 730 },
  executionFailure: { policy: "execution-failure", days: 365 },
};

/** The retention a learning under `key` is published with; null for a key with none. */
export function learningRetentionOf(key: string): LearningRetention | null {
  for (const name of Object.keys(LEARNING_RETENTION) as Array<keyof typeof LEARNING_RETENTION>) {
    if (key.startsWith(MEMORY_FACT_PREFIX[name])) return LEARNING_RETENTION[name];
  }
  return null;
}

/** When a learning under `key`, published at `from`, lapses; null for a key with no retention. */
export function learningExpiryOf(key: string, from: Date): Date | null {
  const retention = learningRetentionOf(key);
  return retention ? new Date(from.getTime() + retention.days * 86_400_000) : null;
}

export function runOutcomeMemoryKey(
  scope: { projectId?: number | null; ticketId?: number | null },
  runId: string | number,
): string {
  const owner = scope.ticketId != null ? `ticket-${scope.ticketId}`
    : scope.projectId != null ? `project-${scope.projectId}`
    : "run";
  const id = String(runId).trim().slice(0, 120) || "run";
  return `${MEMORY_FACT_PREFIX.runOutcome}${owner}:${id}`;
}

export function teamMemoryKey(agentHostId: string, runId: string): string {
  return `${MEMORY_FACT_PREFIX.team}${agentHostId}:${runId}`;
}

export function parseTeamMemoryKey(key: string): { agentHostId: string; runId: string } {
  const [, agentHostId = "", ...run] = key.split(":");
  return { agentHostId, runId: run.join(":") };
}

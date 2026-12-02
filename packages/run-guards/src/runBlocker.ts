/**
 * THE typed blocker a run ends on when it cannot make the requested change (AE-08).
 *
 * One closed set of kinds, declared here and nowhere else: the agent's `report_blocker` tool offers the
 * kinds an agent may report itself, the API validates a reported kind against the same set, and a host
 * that ends a run for its own reason (a spent budget) names its kind from it too. A blocker is built only
 * through {@link createRunBlocker}, which trims, bounds and redacts every text field, so nothing that
 * reaches storage can carry a credential the run observed.
 */
import { redactSecrets } from "@builderforce/secret-redaction";

/** Every blocker kind, and whether an agent may report it itself (a host owns the rest). */
const BLOCKER_KINDS = {
  access_denied: { agentReportable: true },
  missing_dependency: { agentReportable: true },
  environment_unavailable: { agentReportable: true },
  requirements_conflict: { agentReportable: true },
  budget_exhausted: { agentReportable: false },
} as const satisfies Record<string, { agentReportable: boolean }>;

export type RunBlockerKind = keyof typeof BLOCKER_KINDS;

/** The closed set, as a non-empty tuple a schema enum accepts. */
export const RUN_BLOCKER_KINDS = Object.keys(BLOCKER_KINDS) as [RunBlockerKind, ...RunBlockerKind[]];

/** The kinds the agent's own blocker report may name. */
export const AGENT_BLOCKER_KINDS: readonly RunBlockerKind[] = RUN_BLOCKER_KINDS.filter((kind) => BLOCKER_KINDS[kind].agentReportable);

/** Longest evidence or next action a blocker carries. */
export const RUN_BLOCKER_DETAIL_MAX = 240;
/** Longest reason a blocker carries. */
export const RUN_BLOCKER_REASON_MAX = 500;

export interface RunBlocker {
  readonly kind: RunBlockerKind;
  readonly reason: string;
  readonly evidence: string;
  readonly nextAction: string;
}

export class InvalidRunBlockerError extends Error {
  constructor(detail: string) {
    super(`Invalid run blocker: ${detail}`);
    this.name = "InvalidRunBlockerError";
  }
}

export function isRunBlockerKind(value: unknown): value is RunBlockerKind {
  return typeof value === "string" && Object.hasOwn(BLOCKER_KINDS, value);
}

const LIMITS = { reason: RUN_BLOCKER_REASON_MAX, evidence: RUN_BLOCKER_DETAIL_MAX, nextAction: RUN_BLOCKER_DETAIL_MAX } as const;

function boundedText(field: keyof typeof LIMITS, value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new InvalidRunBlockerError(`${field} is required`);
  if (text.length > LIMITS[field]) throw new InvalidRunBlockerError(`${field} exceeds ${LIMITS[field]} characters`);
  return redactSecrets(text);
}

/** Build a blocker: an unknown kind or an empty or over-long field is refused; every text field is redacted. */
export function createRunBlocker(input: { kind: unknown; reason: unknown; evidence: unknown; nextAction: unknown }): RunBlocker {
  if (!isRunBlockerKind(input.kind)) throw new InvalidRunBlockerError(`unknown kind ${JSON.stringify(input.kind)}`);
  return Object.freeze({
    kind: input.kind,
    reason: boundedText("reason", input.reason),
    evidence: boundedText("evidence", input.evidence),
    nextAction: boundedText("nextAction", input.nextAction),
  });
}

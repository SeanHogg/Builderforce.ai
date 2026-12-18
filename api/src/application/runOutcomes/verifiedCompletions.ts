/**
 * MEM-07 — the durable completions the outcome-learning projection reads, one builder per
 * source. Each states WHO verified the completion; the projection (`verifiedOutcomeLearning.ts`)
 * learns only a verified one.
 *
 *   - A CLOUD run (the run tail, after finalize): branch CI the finish gates polled, else the
 *     project's own declared checks run in the platform's sandbox. With neither, the agent's
 *     own claim — self-reported. Keyed on the TASK (`cloudTaskRunId`), so a re-dispatch of an
 *     already-verified task does not learn twice.
 *   - A SYNCED device run (the run-outcome import): its `ci-red-after-merge` label — final, not
 *     red, and the first concluded CI run on the merged commit a SUCCESS — with no regression
 *     label observed. Keyed on the device's run id.
 *
 * The host/VSIX execution update (`updateExecution`) is NOT a source: it carries only the
 * host's own `telemetry.verify` verdict, which is the agent runtime's claim about itself.
 */
import type { InRunVerifyOutcome } from '@builderforce/agent-run';
import { cloudRunId, cloudTaskRunId } from '../../domain/execution/cloudRunId';
import type { ParsedRunOutcome } from '../../domain/runOutcomes/runOutcomeRecord';
import type { OutcomeEvidence, VerifiedCompletion } from '../../domain/runOutcomes/verifiedOutcomeLearning';

/** Confidence of a passing sandbox run of the project's own declared checks. */
const SANDBOX_CONFIDENCE = 0.9;
/** Confidence of CI on the merged commit as a device's labeller observed it. */
const DEVICE_CI_CONFIDENCE = 0.85;
/** Confidence of an agent's own completion claim. Always below the learning floor. */
const SELF_REPORTED_CONFIDENCE = 0.3;
const SELF_REPORTED = { source: 'self-reported' as const, passed: true, confidence: SELF_REPORTED_CONFIDENCE };

/** What the cloud run tail knows when a run has landed. */
export interface CloudCompletionInput {
  tenantId: number;
  projectId: number;
  taskId: number;
  executionId: number;
  summary: string;
  /** The branch CI the finish gates polled confirmed the branch. */
  ciVerified: boolean;
  /** The sandbox verify verdict, when one ran. */
  verify: InRunVerifyOutcome | undefined;
  prOpened: boolean;
  completedAt: Date;
}

/** The cloud tail's view of a landed run, as the learning projection reads it. */
export function cloudVerifiedCompletion(input: CloudCompletionInput): VerifiedCompletion {
  const ran = input.verify?.kind === 'ran' ? input.verify : undefined;
  const verification = input.ciVerified
    ? { source: 'ci' as const, passed: true, confidence: 1 }
    : ran
      ? { source: 'sandbox' as const, passed: ran.reason === 'verify_passed', confidence: SANDBOX_CONFIDENCE }
      : SELF_REPORTED;
  const evidence: OutcomeEvidence[] = [
    { kind: 'execution', id: String(input.executionId) },
    { kind: 'run-outcome', id: cloudRunId(input.executionId) },
    ...(ran ? ran.commands.map((command) => ({ kind: 'check' as const, id: command })) : []),
    ...(input.prOpened ? [{ kind: 'pull-request' as const, id: `execution-${input.executionId}` }] : []),
  ];
  return {
    tenantId: input.tenantId,
    projectId: input.projectId,
    runId: cloudTaskRunId(input.taskId),
    executionId: input.executionId,
    summary: input.summary,
    verification,
    evidence,
    completedAt: input.completedAt,
  };
}

/** Labels whose observed event (`value: true`, final or not) means the change did not hold. */
const REGRESSION_LABELS: ReadonlySet<string> = new Set(['reverted', 'followup-fix', 'ci-red-after-merge', 'review-rejected']);
/** Changed paths named in a synced run's summary. */
const MAX_SUMMARY_PATHS = 8;

/** The deterministic summary of a synced run: what it changed, in how many commits. Empty when it attributed nothing. */
function syncedSummary(record: ParsedRunOutcome): string {
  const paths = [...new Set(record.attributions.map((a) => a.path))];
  if (paths.length === 0) return '';
  const commits = new Set(record.attributions.map((a) => a.commitSha)).size;
  const branch = record.attributions.find((a) => a.branch)?.branch;
  const more = paths.length > MAX_SUMMARY_PATHS ? ` and ${paths.length - MAX_SUMMARY_PATHS} more file(s)` : '';
  return `Verified change to ${paths.slice(0, MAX_SUMMARY_PATHS).join(', ')}${more} in ${commits} commit(s)${branch ? ` on ${branch}` : ''}; CI on the merged commit passed.`;
}

/** A synced device run's outcome record, as the learning projection reads it. */
export function syncedVerifiedCompletion(tenantId: number, projectId: number, record: ParsedRunOutcome): VerifiedCompletion {
  const ci = record.labels.find((l) => l.kind === 'ci-red-after-merge');
  const regressed = record.labels.some((l) => REGRESSION_LABELS.has(l.kind) && l.value === true);
  const greenAfterMerge = ci?.status === 'final' && ci.value === false && ci.evidence.first === 'success';
  const mergedCommit = ci && typeof ci.evidence.commit === 'string' ? ci.evidence.commit : null;
  const evidence: OutcomeEvidence[] = [
    { kind: 'run-outcome', id: record.runId },
    ...(mergedCommit ? [{ kind: 'check' as const, id: `ci-after-merge:${mergedCommit}` }] : []),
    ...record.attributions.map((a) => ({ kind: 'commit' as const, id: a.commitSha })),
  ];
  return {
    tenantId,
    projectId,
    runId: record.runId,
    executionId: null,
    summary: syncedSummary(record),
    verification: ci ? { source: 'ci', passed: greenAfterMerge && !regressed, confidence: DEVICE_CI_CONFIDENCE } : SELF_REPORTED,
    evidence,
    completedAt: record.features.finalizedAt,
  };
}

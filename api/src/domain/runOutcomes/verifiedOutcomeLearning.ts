/**
 * MEM-07 — the pure rules of execution outcome learning: WHICH completion may become a
 * learning, under WHICH key, and WHAT the learned fact says.
 *
 *   - Only a VERIFIED completion learns: a check outside the agent passed (branch CI, the
 *     project's own declared checks in the platform's sandbox, CI on the merged commit of a
 *     synced device run) at or above {@link OUTCOME_LEARNING_MIN_CONFIDENCE}. A completion the
 *     agent merely reported, or one whose check failed, teaches nothing — it would teach the
 *     workforce its own guesses.
 *   - The learning is attributable: it names the run and cites at least one piece of
 *     execution evidence; a completion with none is refused.
 *   - The key is the LOGICAL run id (`verifiedOutcomeMemoryKey`) — the task a cloud run
 *     worked, the device's own run id — never the attempt or the execution, so a retry, a
 *     re-dispatch or a re-delivered completion converges on the one fact.
 *   - The fact carries its retention policy (`LEARNING_RETENTION`, the ONE retention table), so
 *     a later reader (recall, an export, the retention sweep) knows how long it may live.
 *
 * No I/O here; `application/runOutcomes/verifiedOutcomeLearning.ts` performs the write.
 */
import { LEARNING_RETENTION, verifiedOutcomeMemoryKey } from '@builderforce/agent-tools';

/** Where the verdict came from. `self-reported` is the agent's own claim: never a learning. */
export type OutcomeVerificationSource = 'ci' | 'sandbox' | 'self-reported';

/** One piece of evidence the outcome is linked to (`execution:812`, `run-outcome:cloud:812`, `check:npm test`, `commit:ab12…`). */
export interface OutcomeEvidence {
  kind: 'execution' | 'run-outcome' | 'pull-request' | 'check' | 'commit';
  id: string;
}

/** A durable completion, as the learning projection reads it. */
export interface VerifiedCompletion {
  tenantId: number;
  projectId: number;
  /** The LOGICAL run id (`cloud:task:<taskId>` for a cloud task run, the device's run id for a synced one). */
  runId: string;
  /** The execution that landed, when there is one. */
  executionId: number | null;
  /** What the run did — its own summary of the work. */
  summary: string;
  verification: { source: OutcomeVerificationSource; passed: boolean; confidence: number };
  evidence: readonly OutcomeEvidence[];
  completedAt: Date;
}

/** Below this a verdict is a hint, not a verification. */
export const OUTCOME_LEARNING_MIN_CONFIDENCE = 0.8;

/** The retention a verified outcome is published under. */
export const OUTCOME_LEARNING_RETENTION = LEARNING_RETENTION.runOutcome;

/** A completion summary shorter than this teaches nothing (the run-end memory's own floor). */
const MIN_SUMMARY_CHARS = 24;

/** Evidence ids cited in the fact. */
const MAX_EVIDENCE = 12;

export type OutcomeLearningSkip =
  | 'no-run-id'
  | 'self-reported'
  | 'not-verified'
  | 'low-confidence'
  | 'no-evidence'
  | 'empty-summary';

export type OutcomeLearningDecision = { learn: true; key: string } | { learn: false; reason: OutcomeLearningSkip };

/** Whether this completion may become a learning, and its key when it may. */
export function outcomeLearningDecision(completion: VerifiedCompletion): OutcomeLearningDecision {
  const key = verifiedOutcomeMemoryKey(completion.runId);
  if (!key) return { learn: false, reason: 'no-run-id' };
  const { source, passed, confidence } = completion.verification;
  if (source === 'self-reported') return { learn: false, reason: 'self-reported' };
  if (!passed) return { learn: false, reason: 'not-verified' };
  if (!(confidence >= OUTCOME_LEARNING_MIN_CONFIDENCE)) return { learn: false, reason: 'low-confidence' };
  if (citedEvidence(completion.evidence).length === 0) return { learn: false, reason: 'no-evidence' };
  if (completion.summary.trim().length < MIN_SUMMARY_CHARS) return { learn: false, reason: 'empty-summary' };
  return { learn: true, key };
}

/** The distinct, non-empty evidence references, in order, bounded. */
export function citedEvidence(evidence: readonly OutcomeEvidence[]): string[] {
  const seen = new Set<string>();
  for (const e of evidence) {
    const id = e.id.trim();
    if (!id) continue;
    seen.add(`${e.kind}:${id}`);
    if (seen.size >= MAX_EVIDENCE) break;
  }
  return [...seen];
}

/** When the learning lapses under its retention policy. */
export function outcomeLearningExpiry(completion: VerifiedCompletion): Date {
  return new Date(completion.completedAt.getTime() + OUTCOME_LEARNING_RETENTION.days * 86_400_000);
}

/**
 * The fact text. Attempt-independent on purpose, so two deliveries of the same completion
 * render the same fact. `summary` and the evidence are the caller's already-redacted ones.
 */
export function renderOutcomeLearning(completion: VerifiedCompletion, summary: string): string {
  const { source, confidence } = completion.verification;
  const { policy, days } = OUTCOME_LEARNING_RETENTION;
  return [
    summary.trim(),
    `Verified by ${source} (confidence ${confidence.toFixed(2)}).`,
    `Evidence: ${citedEvidence(completion.evidence).join(', ')}`,
    `[outcome run=${completion.runId} retention=${policy}:${days}d completed=${completion.completedAt.toISOString()}]`,
  ].join('\n');
}

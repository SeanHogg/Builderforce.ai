/**
 * MEM-07 — project a VERIFIED run completion into Evermind as ONE attributable learning.
 *
 * Fed where a run's completion becomes durable (`outcomeLearningSeams.ts`: the cloud run tail
 * after the run is finalized, and the synced run-outcome import) and written through the ONE
 * knowledge writer (`writeProjectFactResult`), so recall, export, retention and tenant scoping
 * are the project-facts ones — nothing here is a second store.
 *
 *   - The rules (verified only, evidence required, logical-run key, retention metadata) are
 *     the domain's: `domain/runOutcomes/verifiedOutcomeLearning.ts`.
 *   - Idempotent: a key that already holds a fact is left alone, so a retry, a re-dispatch of
 *     the same task or a re-delivered completion adds no learning.
 *   - Tenant-scoped by construction: the ports are bound to the completion's own tenant and
 *     project, and the writer's store filters on both.
 *   - The summary and the cited check commands are redacted before they are stored:
 *     credentials, then tenant-private data (the shared redactors).
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { redactSecretsAndPrivateData } from '../../infrastructure/security/redactPrivateData';
import {
  outcomeLearningDecision,
  outcomeLearningExpiry,
  renderOutcomeLearning,
  type OutcomeLearningSkip,
  type VerifiedCompletion,
} from '../../domain/runOutcomes/verifiedOutcomeLearning';
import { publishedFactExists } from '../llm/evermindLearningQueue';
import { writeProjectFactResult, type ProjectFactWrite } from '../knowledge/writeProjectFact';
import type { KnowledgeWriteResult } from '../knowledge/writeKnowledge';

/** Provenance label of an outcome learning in `project_facts.source`. */
export const OUTCOME_LEARNING_SOURCE = 'run-outcome';

/** The summary's stored bound (after redaction). */
const MAX_SUMMARY_CHARS = 1_200;

/** Importance of a verified outcome: above an unverified run note (0.6), below an invariant. */
const OUTCOME_LEARNING_IMPORTANCE = 0.7;

/** What the projection needs of the project's memory, bound to ONE tenant and project. */
export interface OutcomeLearningPorts {
  /** Whether a fact already holds this key (the idempotency read). */
  factExists(key: string): Promise<boolean>;
  /** The ONE knowledge writer. */
  writeFact(fact: ProjectFactWrite): Promise<KnowledgeWriteResult>;
}

/** Builds the ports for a completion's own tenant and project — never the caller's choice. */
export type OutcomeLearningPortsFor = (tenantId: number, projectId: number) => OutcomeLearningPorts;

/** The production ports: the project-facts existence read and the ONE writer. */
export function outcomeLearningPortsFor(env: Env, db: Db): OutcomeLearningPortsFor {
  return (tenantId, projectId) => ({
    factExists: publishedFactExists(db, tenantId, projectId),
    writeFact: (fact) => writeProjectFactResult({ env, db, tenantId, projectId }, fact),
  });
}

export type OutcomeLearningResult =
  | { learned: true; key: string }
  | { learned: false; key?: string; reason: OutcomeLearningSkip | 'duplicate' | 'refused' };

/** The completion as it is stored: the summary and every cited check command redacted. */
function redactedForStorage(completion: VerifiedCompletion): { completion: VerifiedCompletion; summary: string } {
  return {
    summary: redactSecretsAndPrivateData(completion.summary.trim()).slice(0, MAX_SUMMARY_CHARS),
    completion: {
      ...completion,
      evidence: completion.evidence.map((e) => (e.kind === 'check' ? { ...e, id: redactSecretsAndPrivateData(e.id) } : e)),
    },
  };
}

/** Learn from one durable completion: at most ONE fact per logical run, ever. */
export async function learnVerifiedOutcome(
  portsFor: OutcomeLearningPortsFor,
  completion: VerifiedCompletion,
): Promise<OutcomeLearningResult> {
  const decision = outcomeLearningDecision(completion);
  if (!decision.learn) return { learned: false, reason: decision.reason };
  const { key } = decision;
  const ports = portsFor(completion.tenantId, completion.projectId);
  if (await ports.factExists(key)) return { learned: false, key, reason: 'duplicate' };
  const stored = redactedForStorage(completion);
  const written = await ports.writeFact({
    key,
    content: renderOutcomeLearning(stored.completion, stored.summary),
    source: OUTCOME_LEARNING_SOURCE,
    expiresAt: outcomeLearningExpiry(completion),
    originExecutionId: completion.executionId,
    importance: OUTCOME_LEARNING_IMPORTANCE,
  });
  return written.factsWritten > 0 ? { learned: true, key } : { learned: false, key, reason: 'refused' };
}

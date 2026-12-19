/**
 * The Evermind learning REVIEW QUEUE — the write half of the learning pipeline
 * (`evermindLearningPipeline.ts` holds review, transfer and the report).
 *
 * A text learn records a run and, when it produced one, a pending candidate. A producer OTHER
 * than a text learn (an incident's lesson, an execution failure a verified run remediated —
 * MEM-08) queues a candidate the same way, tagged with its `producer`, so the extraction key
 * result counts text learns only. Every candidate waits for a reviewer: only an approved one
 * is ever transferred into project facts.
 *
 *   - ONE candidate per producer key, ever: the replay check finds a queued candidate (any
 *     status — a REJECTED one is never re-queued) or the published fact itself, and the
 *     queue's partial unique index (migration 1420) settles a concurrent insert — a conflict
 *     is "already queued". Before 1420 is applied the insert simply never conflicts.
 *   - Producer runs are tombstones: the run sweep keeps them (`sweptTablesBounded.ts`), so the
 *     replay check still finds a decided candidate after the 90-day window.
 */
import { insertProducerLearning, findLearningCandidateByKey, type LearningProducer, type LearningCandidateDraft, type QueuedCandidate } from '../../infrastructure/database/learningCandidateRepository';
export { findLearningCandidateByKey } from '../../infrastructure/database/learningCandidateRepository';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { redactSecretsAndPrivateData } from '../../infrastructure/security/redactPrivateData';
import {
  failureLearningDecision,
  renderFailureLearning,
  type FailureClosure,
  type FailureLearningSkip,
} from '../../domain/incident/failureLearning';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { drizzleKnowledgeStore } from '../knowledge/knowledgeStore';
import { getProjectEvermindHead } from './projectEvermind';

/** The project's Evermind head version (0 when it cannot be read — reported, never thrown). */
export async function headVersion(env: Env, db: Db, tenantId: number, projectId: number): Promise<number> {
  try {
    return (await getProjectEvermindHead(env, db, tenantId, projectId)).version ?? 0;
  } catch (err) {
    reportCaughtError(err, {
      source: 'evermind-learning-pipeline',
      operation: 'read-head',
      level: 'warning',
      context: { tenantId, projectId },
    });
    return 0;
  }
}

export async function queueLearningCandidate(
  env: Env, db: Db, tenantId: number, projectId: number, producer: Exclude<LearningProducer, 'text-learn'>,
  candidate: LearningCandidateDraft,
): Promise<QueuedCandidate> {
  const version = await headVersion(env, db, tenantId, projectId);
  return insertProducerLearning(version, db, tenantId, projectId, producer, candidate);
}

/** Whether a project fact already holds `key` in this tenant's project (the published half of the replay check). */
export function publishedFactExists(db: Db, tenantId: number, projectId: number): (key: string) => Promise<boolean> {
  const store = drizzleKnowledgeStore(db, tenantId, projectId);
  return async (key) => (await store.factAuthor(key)) !== undefined;
}

/** The review queue, bound to ONE tenant's project. */
export interface LearningQueuePort {
  /** The key is already handled: a candidate under it (whatever its status), or its published fact (`id: null`). */
  find(factKey: string): Promise<{ id: number | null; status: string } | null>;
  /** Queue a pending candidate. */
  enqueue(candidate: { statement: string; factKey: string }): Promise<QueuedCandidate>;
}

/** The production queues of one producer: bound per call to ONE tenant's project. */
export function learningQueueFor(
  env: Env,
  db: Db,
  producer: Exclude<LearningProducer, 'text-learn'>,
): (tenantId: number, projectId: number) => LearningQueuePort {
  return (tenantId, projectId) => {
    const factExists = publishedFactExists(db, tenantId, projectId);
    return {
      find: async (factKey) => (await findLearningCandidateByKey(db, tenantId, projectId, factKey))
        ?? ((await factExists(factKey)) ? { id: null, status: 'published' } : null),
      enqueue: (candidate) => queueLearningCandidate(env, db, tenantId, projectId, producer, candidate),
    };
  };
}

export type FailureLearningQueued =
  | { queued: true; candidateId: number | null; factKey: string }
  | { queued: false; reason: FailureLearningSkip | 'replay'; candidateId?: number | null };

/**
 * Queue one closed failure's redacted lesson for review: at most ONE candidate per failure,
 * ever. Throws only on a store failure (the caller reports it).
 */
export async function queueFailureLearning(queue: LearningQueuePort, closure: FailureClosure): Promise<FailureLearningQueued> {
  const decision = failureLearningDecision(closure);
  if (!decision.queue) return { queued: false, reason: decision.reason };
  const existing = await queue.find(decision.factKey);
  if (existing) return { queued: false, reason: 'replay', candidateId: existing.id };
  const written = await queue.enqueue({ statement: renderFailureLearning(closure, redactSecretsAndPrivateData), factKey: decision.factKey });
  if (written.duplicate) return { queued: false, reason: 'replay', candidateId: null };
  return { queued: true, candidateId: written.candidateId, factKey: decision.factKey };
}

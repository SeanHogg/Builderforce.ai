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
import { and, desc, eq } from 'drizzle-orm';
import { evermindLearningCandidates, evermindLearningRuns } from '../../infrastructure/database/schema/delivery';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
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

/** Who proposed a learning: a text learn, or a failure producer (MEM-08). */
export type LearningProducer = 'text-learn' | 'incident' | 'execution-failure';

/** A candidate statement for the review queue. */
export interface LearningCandidateDraft {
  statement: string;
  factKey: string;
  baselineContent?: string | null;
  contradicts?: boolean;
}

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

/**
 * THE text-learn ledger write: one pipeline run, and the pending candidate it produced when it
 * produced one. Returns the candidate's id (null when there is none).
 */
export async function insertLearningRun(
  db: Db,
  scope: { tenantId: number; projectId: number; headVersion: number },
  candidate: LearningCandidateDraft | null,
): Promise<number | null> {
  const { tenantId, projectId } = scope;
  const [run] = await db.insert(evermindLearningRuns).values({
    tenantId,
    projectId,
    headVersion: scope.headVersion,
    produced: candidate != null,
  }).returning({ id: evermindLearningRuns.id });
  if (!run || !candidate) return null;
  const [row] = await db.insert(evermindLearningCandidates).values(candidateRow(tenantId, projectId, run.id, candidate))
    .returning({ id: evermindLearningCandidates.id });
  return row?.id ?? null;
}

function candidateRow(tenantId: number, projectId: number, runId: number, candidate: LearningCandidateDraft) {
  return {
    tenantId,
    projectId,
    runId,
    statement: candidate.statement,
    factKey: candidate.factKey,
    baselineContent: candidate.baselineContent ?? null,
    contradicts: candidate.contradicts ?? false,
  };
}

/** What a queue write did: the new candidate, or `duplicate` when the key was already queued. */
export type QueuedCandidate = { candidateId: number | null; duplicate: false } | { candidateId: null; duplicate: true };

/**
 * Queue a candidate a producer other than a text learn proposes. Returns the candidate's id,
 * or `duplicate` when a concurrent writer queued the same key first (the partial unique index;
 * the run this call opened is removed again, so the ledger holds one run per candidate).
 */
export async function queueLearningCandidate(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  producer: Exclude<LearningProducer, 'text-learn'>,
  candidate: LearningCandidateDraft,
): Promise<QueuedCandidate> {
  const version = await headVersion(env, db, tenantId, projectId);
  const [run] = await db.insert(evermindLearningRuns).values({
    tenantId, projectId, headVersion: version, produced: true, producer,
  }).returning({ id: evermindLearningRuns.id });
  if (!run) return { candidateId: null, duplicate: false };
  // No conflict target: valid before migration 1420 too, when there is no index to conflict on.
  const [row] = await db.insert(evermindLearningCandidates).values(candidateRow(tenantId, projectId, run.id, candidate))
    .onConflictDoNothing()
    .returning({ id: evermindLearningCandidates.id });
  if (row) return { candidateId: row.id, duplicate: false };
  await db.delete(evermindLearningRuns).where(scopedToTenant(evermindLearningRuns, tenantId, eq(evermindLearningRuns.id, run.id)));
  return { candidateId: null, duplicate: true };
}

/** The queued candidate under `factKey` in this tenant's project, whatever its status (the replay check). */
export async function findLearningCandidateByKey(
  db: Db,
  tenantId: number,
  projectId: number,
  factKey: string,
): Promise<{ id: number; status: string } | null> {
  const [row] = await db.select({ id: evermindLearningCandidates.id, status: evermindLearningCandidates.status })
    .from(evermindLearningCandidates)
    .where(and(
      eq(evermindLearningCandidates.tenantId, tenantId),
      eq(evermindLearningCandidates.projectId, projectId),
      eq(evermindLearningCandidates.factKey, factKey),
    ))
    .orderBy(desc(evermindLearningCandidates.id))
    .limit(1);
  return row ?? null;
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

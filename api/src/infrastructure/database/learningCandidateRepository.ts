/** Project-scoped persistence of learning runs and their reviewable candidates. */
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { evermindLearningBaselines, evermindLearningCandidates, evermindLearningRuns } from './schema/delivery';
import { scopedToTenant } from './tenantScope';
import type { Db } from './connection';

/** Who proposed a learning: a text learn, or a failure producer (MEM-08). */
export type LearningProducer = 'text-learn' | 'incident' | 'execution-failure';

/** A candidate statement for the review queue. */
export interface LearningCandidateDraft {
  statement: string;
  factKey: string;
  baselineContent?: string | null;
  contradicts?: boolean;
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
export async function insertProducerLearning(
  version: number,
  db: Db,
  tenantId: number,
  projectId: number,
  producer: Exclude<LearningProducer, 'text-learn'>,
  candidate: LearningCandidateDraft,
): Promise<QueuedCandidate> {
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

export async function reviewLearningCandidate(
  db: Db,
  tenantId: number,
  projectId: number,
  candidateId: number,
  verdict: 'approved' | 'rejected',
  reviewerId: string | null,
): Promise<{ id: number; status: string } | null> {
  const [row] = await db.select({ id: evermindLearningCandidates.id, status: evermindLearningCandidates.status })
    .from(evermindLearningCandidates)
    .where(and(
      eq(evermindLearningCandidates.id, candidateId),
      eq(evermindLearningCandidates.tenantId, tenantId),
      eq(evermindLearningCandidates.projectId, projectId),
    ))
    .limit(1);
  if (!row) return null;
  if (row.status !== 'pending') return row;
  const [updated] = await db.update(evermindLearningCandidates).set({
    status: verdict,
    reviewedAt: new Date(),
    reviewedBy: reviewerId,
  }).where(scopedToTenant(evermindLearningCandidates, tenantId, eq(evermindLearningCandidates.id, row.id))).returning({
    id: evermindLearningCandidates.id,
    status: evermindLearningCandidates.status,
  });
  return updated ?? row;
}

const PENDING_CAP = 50;
const METRIC_CAP = 2000;
/** The producers whose runs are not text learns (see `evermindLearningQueue.ts`). */
const FAILURE_PRODUCERS: readonly Exclude<LearningProducer, 'text-learn'>[] = ['incident', 'execution-failure'];

export async function readLearningReportRows(db: Db, tenantId: number, projectId: number) {
  // The extraction key result is a TEXT-LEARN rate: a producer's run (an incident or execution-failure candidate)
  // always "produces" and would inflate it. Written as `<>` per producer so it reads the same against any row.
  const scope = and(
    eq(evermindLearningRuns.tenantId, tenantId),
    eq(evermindLearningRuns.projectId, projectId),
    ...FAILURE_PRODUCERS.map((producer) => ne(evermindLearningRuns.producer, producer)),
  );
  const candidateScope = and(
    eq(evermindLearningCandidates.tenantId, tenantId),
    eq(evermindLearningCandidates.projectId, projectId),
  );
  const [baseline] = await db.select({
    headVersion: evermindLearningBaselines.headVersion,
    factCount: evermindLearningBaselines.factCount,
    capturedAt: evermindLearningBaselines.capturedAt,
  }).from(evermindLearningBaselines).where(and(
    eq(evermindLearningBaselines.tenantId, tenantId),
    eq(evermindLearningBaselines.projectId, projectId),
  )).limit(1);
  const [runAgg] = await db.select({
    runs: sql<number>`count(*)::int`,
    produced: sql<number>`count(*) filter (where ${evermindLearningRuns.produced})::int`,
  }).from(evermindLearningRuns).where(scope);
  const [candidateAgg] = await db.select({
    candidates: sql<number>`count(*)::int`,
    contradictions: sql<number>`count(*) filter (where ${evermindLearningCandidates.contradicts})::int`,
  }).from(evermindLearningCandidates).where(candidateScope);
  const reviews = await db.select({
    createdAt: evermindLearningCandidates.createdAt,
    reviewedAt: evermindLearningCandidates.reviewedAt,
    benchBefore: evermindLearningCandidates.benchBefore,
    benchAfter: evermindLearningCandidates.benchAfter,
    transferredAt: evermindLearningCandidates.transferredAt,
  }).from(evermindLearningCandidates)
    .where(and(candidateScope, sql`${evermindLearningCandidates.reviewedAt} is not null`))
    .orderBy(desc(evermindLearningCandidates.reviewedAt))
    .limit(METRIC_CAP);
  const pending = await db.select({
    id: evermindLearningCandidates.id,
    statement: evermindLearningCandidates.statement,
    factKey: evermindLearningCandidates.factKey,
    contradicts: evermindLearningCandidates.contradicts,
    baselineContent: evermindLearningCandidates.baselineContent,
    createdAt: evermindLearningCandidates.createdAt,
  }).from(evermindLearningCandidates)
    .where(and(candidateScope, eq(evermindLearningCandidates.status, 'pending')))
    .orderBy(desc(evermindLearningCandidates.createdAt))
    .limit(PENDING_CAP);

  return { baseline, runAgg, candidateAgg, reviews, pending };
}

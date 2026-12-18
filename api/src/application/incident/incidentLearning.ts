/**
 * incidentLearning — turn a CLOSED incident into a learning candidate in the Evermind
 * learning review queue (MEM-08), so the workforce learns from incidents only through an
 * APPROVED remediation.
 *
 * Two seams, one rule (whichever happens LAST queues):
 *   - the post-mortem (`IncidentService.publishPostmortem`) of a resolved incident, with the
 *     RCA's root cause, what went wrong, resolution and remediation tasks;
 *   - the resolve (`IncidentService.updateIncident` → {@link queueResolvedIncidentLearning}) of
 *     an incident whose post-mortem was published BEFORE it was resolved, built from what the
 *     incident row keeps (root cause, RCA link) and the remediation tasks linked to it.
 *
 * The lesson is distilled and redacted by the domain's failure-learning rules
 * (`domain/incident/failureLearning.ts`) and QUEUED (`evermindLearningQueue.ts`). Nothing reaches
 * the project's memory here: a manager reviews the candidate and only an approved one is
 * transferred into project facts, where Evermind recall reads it.
 *
 *   - Unresolved, or resolved without a remediation: nothing is queued.
 *   - Replayed (a second post-mortem, a re-delivered close, the resolve after the post-mortem
 *     queued it): the incident id is the fact key, so nothing new is queued — whatever its
 *     review status, and after the run sweep too (see `evermindLearningQueue.ts`).
 *
 * ── THE TENANT-WIDE INCIDENT ────────────────────────────────────────────────
 * There is no tenant-level corpus — the grain is a project — so a project-less incident
 * falls back to the workspace's ANCHOR project: the oldest active, non-IDE-storage
 * project, which for most workspaces is the Default project provisioned at signup. The
 * lesson says so in its own text.
 */
import { and, asc, eq, ne } from 'drizzle-orm';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { prodIncidents, projects, tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { TaskType } from '../../domain/shared/types';
import { failureLearningDecision, type FailureClosure, type FailureLearningSkip } from '../../domain/incident/failureLearning';
import { learningQueueFor, queueFailureLearning, type LearningQueuePort } from '../llm/evermindLearningQueue';
import { reportCaughtError } from '../observability/caughtErrorReporter';

/** The timeline note written when a lesson is queued. */
export const LESSON_QUEUED_EVENT = {
  kind: 'note',
  actorRef: 'system',
  message: 'Lesson queued for review — once a manager approves it, the workforce will avoid repeating this cause',
} as const;

/** Remediation tasks read for a resolve-time lesson. */
const MAX_REMEDIATION_TASKS = 20;
const REMEDIATION_TITLE_PREFIX = /^Remediation:\s*/i;

/**
 * The workspace's anchor project — where a lesson with no project of its own goes.
 *
 * Oldest ACTIVE, non-IDE-storage project: `is_ide_storage` rows are hidden per-build
 * containers rather than places a person works. Cached, because it changes about never.
 * Exported so a second tenant-wide learner does not re-derive it differently.
 */
export async function resolveAnchorProjectId(env: Env, db: Db, tenantId: number): Promise<number | null> {
  const found = await getOrSetCached(
    env,
    `incident:anchor-project:${tenantId}`,
    async () => {
      const [row] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(
          eq(projects.tenantId, tenantId),
          eq(projects.status, 'active'),
          eq(projects.isIdeStorage, false),
        ))
        .orderBy(asc(projects.id))
        .limit(1);
      // `0` is the "no anchor" sentinel — getOrSetCached cannot cache `undefined`.
      return row?.id ?? 0;
    },
    { kvTtlSeconds: 300 },
  );
  return found > 0 ? found : null;
}

export interface IncidentLearningDeps {
  /** The project a project-less incident's lesson goes to. */
  anchorProject(tenantId: number): Promise<number | null>;
  /** The queue for one tenant's project — the scope is the incident's, never the caller's. */
  queueFor(tenantId: number, projectId: number): LearningQueuePort;
}

/** The production deps: the anchor lookup and the Evermind learning review queue. */
export function incidentLearningDeps(env: Env, db: Db): IncidentLearningDeps {
  return {
    anchorProject: (tenantId) => resolveAnchorProjectId(env, db, tenantId),
    queueFor: (tenantId, projectId) => learningQueueFor(env, db, tenantId, projectId, 'incident'),
  };
}

export type IncidentLearningQueued =
  | { queued: true; candidateId: number | null; factKey: string; projectId: number }
  | { queued: false; reason: FailureLearningSkip | 'replay' | 'no-project'; candidateId?: number | null };

/** A closed incident, with the project it was opened in (null = workspace-wide). */
export type IncidentLearningInput = Omit<FailureClosure, 'kind' | 'failureId' | 'tenantWide' | 'remediationExecutionId'> & {
  incidentId: string;
  projectId: number | null;
};

/**
 * Queue one closed incident's lesson for review. At most ONE candidate per incident, ever.
 * Throws only on a store failure (the caller reports it; a post-mortem never fails on it).
 */
export async function queueIncidentLearning(
  deps: IncidentLearningDeps,
  tenantId: number,
  input: IncidentLearningInput,
): Promise<IncidentLearningQueued> {
  const { incidentId, projectId: ownProject, ...rest } = input;
  const closure: FailureClosure = { ...rest, kind: 'incident', failureId: incidentId, tenantWide: ownProject == null };
  const decision = failureLearningDecision(closure);
  if (!decision.queue) return { queued: false, reason: decision.reason };
  const projectId = ownProject ?? await deps.anchorProject(tenantId).catch((error: unknown) => {
    reportCaughtError(error, {
      source: 'application/incident/incidentLearning.ts', operation: 'anchorProject', level: 'warning', context: { tenantId },
    });
    return null;
  });
  if (projectId == null) return { queued: false, reason: 'no-project' };
  const queued = await queueFailureLearning(deps.queueFor(tenantId, projectId), closure);
  return queued.queued ? { ...queued, projectId } : queued;
}

/** The incident row as the post-mortem and the resolve hold it. */
interface LearnableIncident {
  id: string;
  projectId: number | null;
  status: string;
  title: string;
  severity: string;
  affectedSystem: string | null;
  externalRef: string | null;
  externalUrl: string | null;
}

/**
 * The post-mortem's hand-off (`IncidentService.publishPostmortem`): queue the incident's
 * lesson. Whether a candidate was queued; never throws — a queue failure is reported and
 * must not fail the post-mortem. No env (a test, a tool without one): nothing is queued.
 */
export async function queuePostmortemLearning(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  inc: LearnableIncident,
  rca: Pick<FailureClosure, 'rootCause' | 'whatWentWrong' | 'resolution' | 'remediationTaskIds' | 'postmortemUrl'>,
): Promise<boolean> {
  if (!env) return false;
  try {
    const queued = await queueIncidentLearning(incidentLearningDeps(env, db), tenantId, {
      ...rca,
      incidentId: inc.id,
      projectId: inc.projectId,
      status: inc.status,
      title: inc.title,
      severity: inc.severity,
      affectedSystem: inc.affectedSystem,
      // The help-desk reference and link are the reporter's, not the workforce's.
      privateTerms: [inc.externalRef, inc.externalUrl],
    });
    return queued.queued;
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/incident/incidentLearning.ts', operation: 'queuePostmortemLearning', context: { tenantId, incidentId: inc.id },
    });
    return false;
  }
}

/**
 * The resolve's hand-off (`IncidentService.updateIncident` → status `resolved`): an incident
 * whose post-mortem was published BEFORE it was resolved queued nothing then (it was not
 * resolved), so its lesson is queued now from what is persisted — the stored root cause and
 * RCA link, and the remediation tasks filed against it (their titles are the remediation).
 * No post-mortem yet: nothing here — the post-mortem queues it when it is published.
 * Whether a candidate was queued; never throws.
 */
export async function queueResolvedIncidentLearning(env: Env | undefined, db: Db, tenantId: number, incidentId: string): Promise<boolean> {
  if (!env) return false;
  try {
    const [inc] = await db.select({
      id: prodIncidents.id, projectId: prodIncidents.projectId, status: prodIncidents.status, title: prodIncidents.title,
      severity: prodIncidents.severity, affectedSystem: prodIncidents.affectedSystem, externalRef: prodIncidents.externalRef,
      externalUrl: prodIncidents.externalUrl, rootCause: prodIncidents.rootCause, postmortemUrl: prodIncidents.postmortemUrl,
    }).from(prodIncidents).where(scopedToTenant(prodIncidents, tenantId, eq(prodIncidents.id, incidentId))).limit(1);
    if (!inc?.postmortemUrl) return false;
    // The incident's OWN board task carries the same `incident_id`; only the follow-ups are remediation.
    const remediation = await db.select({ id: tasks.id, title: tasks.title }).from(tasks)
      .where(scopedToTenant(tasks, tenantId, eq(tasks.incidentId, incidentId), ne(tasks.taskType, TaskType.INCIDENT)))
      .orderBy(asc(tasks.id))
      .limit(MAX_REMEDIATION_TASKS);
    return await queuePostmortemLearning(env, db, tenantId, inc, {
      rootCause: inc.rootCause,
      resolution: remediation.map((t) => t.title.replace(REMEDIATION_TITLE_PREFIX, '').trim()).filter(Boolean).join('; ') || null,
      remediationTaskIds: remediation.map((t) => t.id),
      postmortemUrl: inc.postmortemUrl,
    });
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/incident/incidentLearning.ts', operation: 'queueResolvedIncidentLearning', context: { tenantId, incidentId },
    });
    return false;
  }
}

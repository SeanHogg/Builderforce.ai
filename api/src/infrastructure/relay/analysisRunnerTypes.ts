/**
 * What `AnalysisRunnerDO` and its stage modules share: the cursor the DO persists between
 * ticks, the bodies that start or repair a run, and the handle on the DO's own services.
 */
import { parseJsonOr } from '../../domain/shared/json';
import type { DurableErrorReporter } from '../../application/observability/durableErrorReporter';
import type { ArtifactKind } from '../../application/repoanalysis/types';
import { analysisPlanConfig } from '../../application/repoanalysis/analysisPlan';
import type { Env } from '../../env';
import type { Db } from '../database/connection';

export interface StartBody {
  runId: string;
  projectId: number;
  tenantId: number;
  segmentId?: string | null;
  effectivePlan: string;
  triggeredBy?: string | null;
  projectName: string;
  repoIds: string[];
  /** The board Task this run is surfaced as, and its runtime execution row. */
  taskId?: number | null;
  executionId?: number | null;
}

/** Re-run just these artifact kinds on an already-finished run. */
export type RetryBody = Omit<StartBody, 'repoIds' | 'taskId' | 'executionId'> & { kinds: ArtifactKind[] };

/**
 * The board rows a run was surfaced as. Written at `/start` under its own key and
 * NEVER deleted with the cursor, so a retry that arrives long after the run
 * finished can still close the same task/execution instead of orphaning them.
 */
export interface OriginRef {
  taskId: number | null;
  executionId: number | null;
}

export type Stage = 'fetching' | 'analyzing' | 'writing_back' | 'done';

export interface Cursor {
  runId: string;
  projectId: number;
  tenantId: number;
  segmentId: string | null;
  effectivePlan: string;
  triggeredBy: string | null;
  projectName: string;
  taskId: number | null;
  executionId: number | null;
  stage: Stage;
  repoQueue: string[];
  repoCursor: number;
  repoAttempts: number;
  artifactQueue: ArtifactKind[];
  artifactCursor: number;
  tokenBudget: number;
  tokensUsed: number;
  anyArtifactFailed: boolean;
}

/** The DO's services a stage module works with. */
export interface AnalysisHost {
  readonly db: Db;
  readonly env: Env;
  /** Bound once by the DO so no call site can forget the runtime override. */
  readonly reportError: DurableErrorReporter;
}

/** The cursor of a run entering `stage` with the given queues; the fields a start and a retry share are written once. */
export function newCursor(
  body: RetryBody | StartBody,
  origin: OriginRef,
  entry: Pick<Cursor, 'stage' | 'repoQueue' | 'artifactQueue'>,
): Cursor {
  return {
    runId: body.runId,
    projectId: body.projectId,
    tenantId: body.tenantId,
    segmentId: body.segmentId ?? null,
    effectivePlan: body.effectivePlan,
    triggeredBy: body.triggeredBy ?? null,
    projectName: body.projectName,
    taskId: origin.taskId,
    executionId: origin.executionId,
    repoCursor: 0,
    repoAttempts: 0,
    artifactCursor: 0,
    // Plan entitlement lives in the application layer — the retry path asks the same question.
    tokenBudget: analysisPlanConfig(body.effectivePlan).tokenBudget,
    tokensUsed: 0,
    anyArtifactFailed: false,
    ...entry,
  };
}

export const safeJson = <T>(raw: string | null): T | null => parseJsonOr<T | null>(raw, null);

export const ARTIFACT_TITLES: Record<ArtifactKind, string> = {
  diagnostic: 'Repository Diagnostic',
  recommendation: 'Modernization Recommendation',
  business: 'Business Summary',
  arch_4plus1: '4+1 Architecture Views',
  antipatterns: 'Anti-Patterns Report',
  principles: 'Design Principles Assessment',
};

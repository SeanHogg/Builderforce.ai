/**
 * cloudRecall — the CLOUD binding of the run's knowledge recall port (OWN-G010,
 * `@builderforce/agent-run` `RecallSource`, docs/specs/own-model.md §5 "Run context").
 *
 * The project's BFKP knowledge index, read through THE canonical knowledge query
 * (`knowledge/knowledgeRecallSource.ts` → `searchKnowledgeGraph`) and admitted by THE knowledge
 * arm's rule (`memory/recallKnowledgeArm.ts` `isAdmissibleKnowledgeHit`: the run's own tenant and
 * project, a live non-fact node, a non-secret source). No query of its own, no cache of its own:
 * the index's plan is cached per knowledge version, and the run asks once (`perRunRecall`).
 * A failing index is REPORTED and answers no knowledge.
 */
import { perRunRecall, reportingRecall, type RecallHit, type RecallSource } from '@builderforce/agent-run';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { projectKnowledgeRecallSource, type KnowledgeRecallSource } from '../knowledge/knowledgeRecallSource';
import { isAdmissibleKnowledgeHit } from '../memory/recallKnowledgeArm';
import { reportCaughtError } from '../observability/caughtErrorReporter';

const SOURCE = 'application/runtime/cloudRecall.ts';

/** The knowledge index of one (tenant, project) as the run's recall port. */
export function knowledgeRecallPort(source: KnowledgeRecallSource): RecallSource {
  const owner = { tenantId: source.tenantId, projectId: source.projectId };
  return {
    async recall(request): Promise<RecallHit[]> {
      if (!request.query.trim()) return [];
      const snapshot = await source.open();
      if (snapshot.roots === 0) return [];
      const hits = await snapshot.search(request.query, request.limit);
      return hits
        .filter((hit) => isAdmissibleKnowledgeHit(hit, owner))
        .slice(0, request.limit)
        .map((hit) => ({ text: hit.text, source: hit.source, ...(hit.rootStale ? { stale: true } : {}) }));
    },
  };
}

/** The cloud run's recall port, or none for a run with no project (no knowledge scope to read). */
export function cloudRecallSource(env: Env, db: Db, tenantId: number, projectId: number | null | undefined): RecallSource | undefined {
  if (!projectId || projectId <= 0) return undefined;
  return perRunRecall(reportingRecall(knowledgeRecallPort(projectKnowledgeRecallSource(env, db, tenantId, projectId)), (error) => {
    reportCaughtError(error, { source: SOURCE, operation: 'run-recall', level: 'warning', context: { tenantId, projectId } });
  }));
}

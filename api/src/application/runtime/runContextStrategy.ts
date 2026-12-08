/**
 * The STRATEGY block of a run's context — the objectives and key results the work advances.
 * Split out of `runContextSource.ts` (which assembles every block and re-exports this loader) so the
 * assembler stays an assembler and the OKR read has one home.
 */
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { keyResults, objectiveLinks, objectives } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { pmoVersionKey } from '../pmo/pmoCacheKeys';
import { reportCaughtError } from '../observability/caughtErrorReporter';

const STRATEGY_TTL = { kvTtlSeconds: 300, l1TtlMs: 30_000 };
/** Enough to steer a run; more than this is noise in every prompt on the project. */
const MAX_OBJECTIVES = 6;
const MAX_KEY_RESULTS_PER_OBJECTIVE = 4;

/**
 * STRATEGY — the objectives and key results this work advances.
 *
 * The active objectives scoped directly to the project (`objectives.project_id`, 0268)
 * PLUS any objective linked to THIS ticket through `objective_links`, each with its key
 * results and their current measured position. This is the block no surface had: agents
 * were told to update OKR progress with `builtin_objectives_update` while being shown no
 * objective to update.
 *
 * Best-effort: '' on any miss.
 */
export async function loadStrategyContext(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  taskId?: number,
): Promise<string> {
  const version = await getCacheVersion(env, pmoVersionKey(tenantId)).catch(() => '0');
  return getOrSetCached(
    env,
    `run-context:strategy:${tenantId}:${projectId}:${taskId ?? '-'}:${version}`,
    async () => {
      try {
        const linkedIds = taskId
          ? (await db
              .select({ objectiveId: objectiveLinks.objectiveId })
              .from(objectiveLinks)
              .where(and(eq(objectiveLinks.tenantId, tenantId), eq(objectiveLinks.taskId, taskId))))
              .map((r) => r.objectiveId)
          : [];

        const scopeFilter = linkedIds.length
          ? or(eq(objectives.projectId, projectId), inArray(objectives.id, linkedIds))
          : eq(objectives.projectId, projectId);

        const rows = await db
          .select({
            id: objectives.id,
            title: objectives.title,
            description: objectives.description,
            status: objectives.status,
            period: objectives.period,
          })
          .from(objectives)
          .where(and(eq(objectives.tenantId, tenantId), eq(objectives.status, 'active'), scopeFilter))
          .orderBy(desc(objectives.updatedAt))
          .limit(MAX_OBJECTIVES);
        if (rows.length === 0) return '';

        // ONE query for every key result across the selected objectives — never N+1.
        const krs = await db
          .select({
            objectiveId: keyResults.objectiveId,
            title: keyResults.title,
            currentValue: keyResults.currentValue,
            targetValue: keyResults.targetValue,
            unit: keyResults.unit,
            status: keyResults.status,
          })
          .from(keyResults)
          .where(and(eq(keyResults.tenantId, tenantId), inArray(keyResults.objectiveId, rows.map((r) => r.id))));

        const byObjective = new Map<string, typeof krs>();
        for (const kr of krs) {
          const list = byObjective.get(kr.objectiveId) ?? [];
          if (list.length < MAX_KEY_RESULTS_PER_OBJECTIVE) list.push(kr);
          byObjective.set(kr.objectiveId, list);
        }

        const linked = new Set(linkedIds);
        const lines: string[] = [];
        for (const o of rows) {
          const marker = linked.has(o.id) ? ' — **linked to this ticket**' : '';
          lines.push(`### ${o.title}${o.period ? ` (${o.period})` : ''}${marker}`);
          if (o.description?.trim()) lines.push(o.description.trim());
          for (const kr of byObjective.get(o.id) ?? []) {
            const unit = kr.unit ? ` ${kr.unit}` : '';
            lines.push(`- KR: ${kr.title} — ${kr.currentValue}${unit} of ${kr.targetValue}${unit} (${kr.status})`);
          }
          lines.push('');
        }
        return `## Strategic objectives this work serves\n\n`
          + `These are the ACTIVE OKRs for this project. Keep your work aligned to them, and when what `
          + `you ship moves one, record it with the \`builtin_objectives_update\` / `
          + `\`builtin_key_results_update\` tools rather than leaving the goal stale.\n\n`
          + lines.join('\n').trimEnd();
      } catch (error) {
        reportCaughtError(error, { source: 'application/runtime/runContextStrategy.ts', operation: 'loadStrategyContext', context: { logMessage: '[run-context] strategy load failed', details: { tenantId, projectId, taskId, error } } });
        return '';
      }
    },
    STRATEGY_TTL,
  ).catch(() => '');
}

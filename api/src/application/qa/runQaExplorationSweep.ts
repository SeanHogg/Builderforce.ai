import { eachRow } from '../operations/eachRow';
/**
 * runQaExplorationSweep — the scheduler half of the Agentic Tester.
 *
 * Fired from the frequent cron tick (api/src/index.ts scheduled()). For every
 * enabled qa_schedules row whose next_run_at has elapsed, it snapshots the
 * heatmap, derives an exploration plan, enqueues a `qa_explorations` row
 * (trigger='schedule'), and re-arms next_run_at from the cron expression.
 *
 * This is what makes the QA agent run "as part of a workflow" on a cadence —
 * the platform drives it, not a GitHub Action. A runner (container/agent
 * surface) then claims the queued exploration via POST /api/qa/explorations/claim.
 */

import { and, asc, eq } from 'drizzle-orm';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { qaExplorations, qaTargets } from '../../infrastructure/database/schema';
import { QaHeatmapService } from './QaHeatmapService';
import { buildExplorationPlan } from './qaTypes';
import { deriveTargetZones } from './deriveTargetRoutes';
import { dispatchQaRunner } from './dispatchQaRunner';
import { armNextRun, rearmSchedule, selectDue } from '../schedule/dueSchedules';
import { QA_SCHEDULES } from '../schedule/dueScheduleKinds';
import type { Env } from '../../env';

async function resolveTargetUrl(
  db: Db,
  tenantId: number,
  projectId: number,
  targetId: string | null,
): Promise<{ id: string; baseUrl: string } | null> {
  if (targetId) {
    const [t] = await db
      .select({ id: qaTargets.id, baseUrl: qaTargets.baseUrl })
      .from(qaTargets)
      .where(and(eq(qaTargets.id, targetId), eq(qaTargets.tenantId, tenantId)))
      .limit(1);
    if (t) return t;
  }
  const [def] = await db
    .select({ id: qaTargets.id, baseUrl: qaTargets.baseUrl })
    .from(qaTargets)
    .where(and(eq(qaTargets.tenantId, tenantId), eq(qaTargets.projectId, projectId), eq(qaTargets.status, 'active')))
    .orderBy(asc(qaTargets.isDefault))
    .limit(1);
  return def ?? null;
}

export async function runQaExplorationSweep(env: Env, db: Db = buildDatabase(env)): Promise<{ enqueued: number; rearmed: number }> {
  const now = new Date();

  const due = await selectDue(db, QA_SCHEDULES, now);

  let enqueued = 0;
  let rearmed = 0;
  const heatmap = new QaHeatmapService(db, env);

  await eachRow(due, {
    source: 'application/qa/runQaExplorationSweep.ts',
    operation: 'runQaExplorationSweep',
    describe: (s) => ({ logMessage: `[qa-sweep] schedule ${s.id} failed` }),
  }, async (s) => {
    // A malformed cron can't be re-armed: the kind disables just this row (null next_run_at
    // counts as due, so leaving it enabled would retry it every pass) and the sweep moves on.
    const armed = armNextRun(QA_SCHEDULES, s.cron, s.timezone, now, 'application/qa/runQaExplorationSweep.ts');
    const recordResult = (lastStatus: string) => rearmSchedule(db, QA_SCHEDULES, s, { now, armed, set: { lastStatus } });
    if (armed.invalid) {
      await recordResult('invalid_cron');
      return;
    }
    let lastStatus = 'enqueued';
    try {
      const target = await resolveTargetUrl(db, s.tenantId, s.projectId, s.targetId);
      if (!target) {
        lastStatus = 'no_target';
      } else {
        // Rank THIS schedule's project (plus the app-shell events that belong to
        // no project). Pooling the whole tenant planned one product's routes from
        // another product's traffic.
        let zones = await heatmap.rankZones(s.tenantId, {
          sinceDays: s.sinceDays,
          limit: s.heatBudget * 3,
          projectId: s.projectId,
        });
        if (zones.length === 0) {
          // A schedule that finds no heat used to record `no_heat` and enqueue
          // NOTHING — so a scheduled tester on a site with no captured usage
          // never ran at all. Derive the routes the site's root links to instead;
          // `deriveTargetZones` degrades to the root alone when the target is
          // unreachable, so the schedule always produces a real run.
          zones = await deriveTargetZones(env, target.baseUrl, s.heatBudget);
          lastStatus = 'enqueued_derived';
        }
        {
          const plan = buildExplorationPlan(zones, s.heatBudget);
          const [exploration] = await db.insert(qaExplorations).values({
            tenantId: s.tenantId, segmentId: s.segmentId ?? undefined, projectId: s.projectId,
            targetId: target.id, credentialId: s.credentialId,
            status: 'queued', trigger: 'schedule',
            heatBudget: s.heatBudget, sinceDays: s.sinceDays,
            plan: JSON.stringify(plan), heatZones: JSON.stringify(zones), model: null,
            zonesPlanned: zones.length, targetUrl: target.baseUrl,
            createdBy: `schedule:${s.id}`, updatedAt: now,
          }).returning({ id: qaExplorations.id });
          enqueued++;
          // Dispatch the managed runner container to drain it now. No-op when the
          // QA_RUNNER_CONTAINER binding isn't provisioned (the row stays queued for
          // an external runner). Best-effort: a dispatch failure must not wedge the
          // sweep — the reaper / next claim still picks the queued row up.
          if (exploration) {
            const dispatched = await dispatchQaRunner(env, { explorationId: exploration.id, tenantId: s.tenantId, projectId: s.projectId }).catch(() => false);
            if (!dispatched) lastStatus = 'enqueued_undispatched';
          }
        }
      }
    } catch (err) {
      lastStatus = 'error';
      throw err; // reported by eachRow, after the watermark below has advanced
    } finally {
      // Re-arm from the cron expression (an unsatisfiable one retries in a day).
      await recordResult(lastStatus);
      rearmed++;
    }
  });

  return { enqueued, rearmed };
}

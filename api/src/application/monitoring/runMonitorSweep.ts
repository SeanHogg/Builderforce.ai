import { eachRow } from '../operations/eachRow';
/**
 * runMonitorSweep — the frequent-tick (every 5 min) cron that evaluates sweep-driven
 * monitors: heartbeat staleness, HTTP checks, and metric thresholds. Webhook/manual
 * monitors are signal-driven and skipped here. A breach opens an incident + pages
 * on-call via MonitorEvaluationService.applyResult. Best-effort per monitor.
 *
 * Every due monitor is EVALUATED each tick (the schema has no per-monitor check cadence,
 * and a breach must page within one tick), but a healthy, unchanged monitor is no
 * longer WRITTEN each tick — see monitorCheckStamp.ts.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { monitors } from '../../infrastructure/database/schema';
import { MonitorEvaluationService } from './MonitorEvaluationService';
import type { Env } from '../../env';

const SWEEP_TYPES = ['heartbeat', 'http_check', 'metric_threshold'];

/**
 * Evaluate up to this many monitors at once. A single slow http_check monitor
 * (network latency / timeout) must not serialize the whole tenant's sweep behind it,
 * but an unbounded fan-out could exhaust the Worker's subrequest budget — so cap it.
 */
const SWEEP_CONCURRENCY = 8;

export interface MonitorSweepResult {
  evaluated: number;
  breached: number;
  recovered: number;
}

export async function runMonitorSweep(env: Env, db: Db = buildDatabase(env)): Promise<MonitorSweepResult> {
  const svc = new MonitorEvaluationService(db);
  const active = await db.select().from(monitors)
    .where(and(eq(monitors.active, true), inArray(monitors.monitorType, SWEEP_TYPES)))
    .limit(1000);

  const out: MonitorSweepResult = { evaluated: 0, breached: 0, recovered: 0 };
  const now = new Date();

  const evaluateOne = async (m: typeof active[number]): Promise<void> => {
    const result = await svc.evaluateMonitor(m, env, now);
    if (result === 'skip') return;
    // Counter mutation is safe: JS is single-threaded, so these run to completion
    // between awaits without interleaving mid-statement.
    out.evaluated += 1;
    if (result === 'breach' && m.status !== 'breached') out.breached += 1;
    if (result === 'ok' && m.status === 'breached') out.recovered += 1;
    await svc.applyResult(m.tenantId, m, result, env);
  };

  // Bounded-concurrency pool (the shared `runtime/boundedPool.ts` primitive): N workers
  // pull from one cursor until drained, so a slow monitor stalls its own worker and not
  // the sweep. No deadline — every active monitor must be evaluated on the tick it is
  // due, and a partial evaluation would read as "no breach".
  await eachRow(
    active,
    {
      source: 'application/monitoring/runMonitorSweep.ts',
      operation: 'evaluateOne',
      describe: (m) => ({ logMessage: 'monitor', details: m.id }),
      concurrency: SWEEP_CONCURRENCY,
    },
    evaluateOne,
  );

  return out;
}

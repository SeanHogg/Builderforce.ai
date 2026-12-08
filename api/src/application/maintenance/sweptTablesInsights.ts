/**
 * Swept Insights (session replay) relations — PRD 33 D3, the operational telemetry
 * mirrored on core (migration 1217). The daily rollups keep 13 months; every one is an
 * additive counter table with no visitor in it, so an age window is the whole policy.
 */
import { lt } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { boundedDelete } from './boundedPurge';
import { OPERATIONAL } from './sweptTablesBounded';
import { DAY_MS, MINUTE_MS } from '../../domain/shared/time';
import { ROLLUP_DAYS, type SweptTable } from './sweptTableTypes';
import {
  replayBreakdownDaily,
  replayHeatDaily,
  replayIssueDaily,
  replayIssues,
  replayLive,
  replayRecordings,
  replayRouteDaily,
  replayVitalsDaily,
} from '../../infrastructure/database/schema';

/** `YYYY-MM-DD` (UTC) for a `date` column cutoff. */
const utcDay = (at: Date): string => at.toISOString().slice(0, 10);
const ROLLUP_RATIONALE = 'Insights daily rollup (13 months, D3): additive counts per route x day x release x device, with no visitor in them; nothing reads a day older than the 13-month comparison window.';

export const INSIGHTS_SWEPT_TABLES: readonly SweptTable[] = [
  {
    relation: 'replay_route_daily',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    pressureFloorDays: 90,
    rationale: ROLLUP_RATIONALE,
    purge: (db, cutoff) => boundedDelete(db, replayRouteDaily, acrossTenants(replayRouteDaily, 'scheduled_sweep', lt(replayRouteDaily.day, utcDay(cutoff)))),
  },
  {
    relation: 'replay_breakdown_daily',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    pressureFloorDays: 90,
    rationale: ROLLUP_RATIONALE,
    purge: (db, cutoff) => boundedDelete(db, replayBreakdownDaily, acrossTenants(replayBreakdownDaily, 'scheduled_sweep', lt(replayBreakdownDaily.day, utcDay(cutoff)))),
  },
  {
    relation: 'replay_heat_daily',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    pressureFloorDays: 90,
    rationale: ROLLUP_RATIONALE,
    purge: (db, cutoff) => boundedDelete(db, replayHeatDaily, acrossTenants(replayHeatDaily, 'scheduled_sweep', lt(replayHeatDaily.day, utcDay(cutoff)))),
  },
  {
    relation: 'replay_vitals_daily',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    pressureFloorDays: 90,
    rationale: ROLLUP_RATIONALE,
    purge: (db, cutoff) => boundedDelete(db, replayVitalsDaily, acrossTenants(replayVitalsDaily, 'scheduled_sweep', lt(replayVitalsDaily.day, utcDay(cutoff)))),
  },
  {
    relation: 'replay_issue_daily',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    pressureFloorDays: 90,
    rationale: 'Insights issue sessions per day (13 months, D3). Child of replay_issues; aged by its own day.',
    purge: (db, cutoff) => boundedDelete(db, replayIssueDaily, lt(replayIssueDaily.day, utcDay(cutoff))),
  },
  {
    relation: 'replay_issues',
    connections: OPERATIONAL,
    retentionDays: ROLLUP_DAYS,
    rationale: 'Insights issue groups not seen for 13 months — their daily rows are gone, so nothing could rank them.',
    purge: (db, cutoff) => boundedDelete(db, replayIssues, acrossTenants(replayIssues, 'scheduled_sweep', lt(replayIssues.lastSeenAt, cutoff))),
  },
  {
    relation: 'replay_recordings',
    connections: OPERATIONAL,
    // The BACKSTOP at the longest site window (90 days). Each site's own window
    // (30 by default) is applied by `replayRetention.purgeExpiredRecordings`, which
    // also sweeps the R2 bytes; this entry catches rows whose site no longer exists
    // and gives the relation its vacuum.
    retentionDays: 90,
    rationale: 'Kept Insights recordings: per-site retention (D3) is the replay retention pass; this is the 90-day ceiling and the vacuum.',
    purge: (db, cutoff) => boundedDelete(db, replayRecordings, acrossTenants(replayRecordings, 'scheduled_sweep', lt(replayRecordings.startedAt, cutoff))),
  },
  {
    relation: 'replay_live',
    connections: OPERATIONAL,
    // A one-day window is the registry's smallest unit; presence is only "live" for
    // five minutes, so the purge moves the cutoff up to now − 5 min (ingest also
    // purges each site's stale rows once a minute).
    retentionDays: 1,
    rationale: 'Insights live presence: a row older than five minutes is not live and nothing reads it.',
    purge: (db, cutoff) => boundedDelete(db, replayLive, acrossTenants(replayLive, 'scheduled_sweep',
      lt(replayLive.lastSeenAt, new Date(cutoff.getTime() + DAY_MS - 5 * MINUTE_MS)))),
  },
];

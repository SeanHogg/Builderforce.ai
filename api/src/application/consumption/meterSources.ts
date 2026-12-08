/**
 * Where each consumption meter's numbers come from — ONE entry per meter, keyed by the shared
 * registry's `MeterKey` (`@builderforce/consumption-contract` owns the keys, units and order).
 * `Record<MeterKey, …>` makes a registry key without a source a compile error, so adding a meter
 * is this one entry (plus its registry line), not an edit to the snapshot builder.
 *
 * Two kinds, because the two read at different times:
 *   - FLOW meters are month-to-date sums: a per-day scan read in parallel with the tenant row,
 *     whose allowance is a field of {@link MeterLimits} (resolved from the same inputs the gates use);
 *   - SNAPSHOT meters are measured after the tenant resolves (they need its plan or licences), and
 *     return null when the workspace should not see the meter at all.
 */
import type { MeterKey } from '@builderforce/consumption-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { TenantPlan } from '../../domain/shared/types';
import type { DailyCount } from '../shared/dailyTenantCounts';
import type { MeterLimits } from './meters';
import { dailyTenantIngestionBytes, tenantIngestionBytesByProvider } from '../ingestion/ingestionLedger';
import { dailyTenantErrorEvents } from '../quality/errorEventsLedger';
import { dailyTenantFeedbackSubmissions } from '../feedback/feedbackLedger';
import { dailyTenantOutboundFetches } from '../web/outboundFetchLedger';
import { dailyTenantCloudRuns } from '../runtime/cloudRunLedger';
import { dailyTenantCreditSpend } from '../credits/creditUsage';
import { dailyTenantContainerMinutes } from '../credits/containerMinutesUsage';
import { usageSnapshot } from '../replay/replayUsage';
import { dataStorageMeterInput } from '../storage/tenantStorageCap';

/** What a flow meter's scan reads: the month so far, on the database its ledger lives in. */
export interface MeterReadContext {
  db: Db;
  /** The operational database (the ingestion ledger's home). */
  ingestionDb: Db;
  tenantId: number;
  monthStart: Date;
}

/** What a snapshot meter measures against, once the tenant's plan is resolved. */
export interface MeterTenantContext {
  db: Db;
  env: Env | undefined;
  tenantId: number;
  effectivePlan: TenantPlan;
  limitsEffectiveFrom: string | null;
  tenantUsageOverride: number | null;
  /** The caller's plan usage-limit exemption (`domain/tenant/usageLimitsExempt`). */
  limitsExempt: boolean;
  /** Capability licences the workspace holds (Insights → `sessionReplay`). */
  heldFeatures: readonly string[];
}

export interface FlowMeterSource {
  kind: 'flow';
  /** The {@link MeterLimits} field that is this meter's monthly allowance. */
  limit: keyof MeterLimits;
  daily(ctx: MeterReadContext): Promise<DailyCount[]>;
  /** An optional per-source split of the month's total (shown under the meter). */
  breakdown?(ctx: MeterReadContext): Promise<Array<{ key: string; used: number }>>;
}

export interface SnapshotMeterSource {
  kind: 'snapshot';
  measure(ctx: MeterTenantContext): Promise<{ used: number; limit: number } | null>;
}

export type MeterSource = FlowMeterSource | SnapshotMeterSource;

export const METER_SOURCES: Readonly<Record<MeterKey, MeterSource>> = {
  ai_credits: { kind: 'flow', limit: 'aiCredits', daily: (c) => dailyTenantCreditSpend(c.db, c.tenantId, c.monthStart) },
  container_minutes: { kind: 'flow', limit: 'containerMinutes', daily: (c) => dailyTenantContainerMinutes(c.db, c.tenantId, c.monthStart) },
  cloud_runs: { kind: 'flow', limit: 'cloudRuns', daily: (c) => dailyTenantCloudRuns(c.db, c.tenantId, c.monthStart) },
  ingestion: {
    kind: 'flow',
    limit: 'ingestion',
    daily: (c) => dailyTenantIngestionBytes(c.ingestionDb, c.tenantId, c.monthStart),
    breakdown: (c) => tenantIngestionBytesByProvider(c.ingestionDb, c.tenantId, c.monthStart),
  },
  // The storage snapshot: the guard's own cap against the newest `tenant_storage_usage` row.
  data_storage: {
    kind: 'snapshot',
    measure: (c) => dataStorageMeterInput(c.db, c.tenantId, c.env, {
      effectivePlan: c.effectivePlan,
      limitsEffectiveFrom: c.limitsEffectiveFrom,
      tenantUsageOverride: c.tenantUsageOverride,
      limitsExempt: c.limitsExempt,
    }),
  },
  error_events: { kind: 'flow', limit: 'errorEvents', daily: (c) => dailyTenantErrorEvents(c.db, c.tenantId, c.monthStart) },
  outbound_fetches: { kind: 'flow', limit: 'outboundFetches', daily: (c) => dailyTenantOutboundFetches(c.db, c.tenantId, c.monthStart) },
  feedback_submissions: { kind: 'flow', limit: 'feedbackSubmissions', daily: (c) => dailyTenantFeedbackSubmissions(c.db, c.tenantId, c.monthStart) },
  // Insights recordings (PRD 33 D4) — only for a workspace that installed Insights, and from the
  // SAME wallet snapshot ingest enforces (`replay/replayUsage`): used this month against free
  // allowance + credits. Never superadmin-unlimited (D17).
  replay_recordings: {
    kind: 'snapshot',
    measure: async (c) => {
      if (!c.heldFeatures.includes('sessionReplay')) return null;
      const usage = await usageSnapshot(c.env, c.db, c.tenantId);
      return { used: usage.used, limit: usage.limit };
    },
  },
};

/** The sources as `[key, source]` pairs of one kind. */
export function meterSourcesOf<K extends MeterSource['kind']>(kind: K): Array<[MeterKey, Extract<MeterSource, { kind: K }>]> {
  return (Object.entries(METER_SOURCES) as Array<[MeterKey, MeterSource]>)
    .filter((entry): entry is [MeterKey, Extract<MeterSource, { kind: K }>] => entry[1].kind === kind);
}

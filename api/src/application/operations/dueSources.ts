/**
 * dueSources — every table the Operations page counts "due" rows over, declared as DATA.
 *
 * The four cron-schedule kinds come from the `dueSchedules` registry (the sweeps' own kinds), so a
 * scheduled surface added there is counted here without a second list. The two campaign tables have
 * no enabled flag — a campaign is armed while it waits in its channel's scheduled status — so they
 * are declared here beside them.
 */
import { and, inArray, isNotNull, lte, type AnyColumn } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../../infrastructure/database/connection';
import { marketingCampaigns, socialCampaigns } from '../../infrastructure/database/schema';
import { dueStatuses, type CampaignKind } from '../shared/campaignLifecycle';
import { DUE_SCHEDULE_KINDS } from '../schedule/dueScheduleKinds';
import { dueSourceOf, summarizeDue, type DueSource, type DueSummary } from '../schedule/dueSchedules';

interface NamedDueSource {
  name: string;
  source: (now: Date) => DueSource;
}

function campaignSource(name: string, table: PgTable, kind: CampaignKind, status: AnyColumn, scheduledAt: AnyColumn): NamedDueSource {
  return {
    name,
    source: (now) => {
      const armed = and(inArray(status, dueStatuses(kind)), isNotNull(scheduledAt));
      return { table, nextRunAt: scheduledAt, armed, elapsed: and(armed, lte(scheduledAt, now)) };
    },
  };
}

/** Every due source, in report order. Adding a scheduled surface is one entry here (or a new `DueScheduleKind`). */
export const DUE_SOURCES: readonly NamedDueSource[] = [
  ...DUE_SCHEDULE_KINDS.map((kind): NamedDueSource => ({ name: kind.name, source: (now) => dueSourceOf(kind, now) })),
  campaignSource('marketing_campaigns', marketingCampaigns, 'email', marketingCampaigns.status, marketingCampaigns.scheduledAt),
  campaignSource('social_campaigns', socialCampaigns, 'social', socialCampaigns.status, socialCampaigns.scheduledAt),
];

export interface DueReading extends DueSummary {
  name: string;
}

/** One statement per source (each is an index probe over a bounded table), in parallel. */
export async function collectDue(db: Db, now: Date): Promise<DueReading[]> {
  return Promise.all(DUE_SOURCES.map(async ({ name, source }) => ({ name, ...(await summarizeDue(db, source(now), now)) })));
}

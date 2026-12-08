/**
 * Platform Admin › Usage tab.
 *
 * Self-contained panel extracted from the monolithic admin page. Loads LLM
 * usage stats (windowed by `usageDays`) plus the latest per-vendor health rows,
 * then composes the totals cards, daily-request chart, by-vendor summary (with
 * manual health probes), by-model table and failover table, and offers an
 * "AI Analyze" button that ships the window's usage data to the gateway and
 * returns a Claude Code prompt to tune the LLM endpoint. Each section lives in
 * `./usage/`.
 */

import React, { useMemo, useState } from 'react';
import { adminApi, type LlmUsageStats, type VendorHealthRow } from '@/lib/adminApi';
import { AdminError, AdminLoading, useAdminData } from '../adminShared';
import { aggregateByVendor } from './usage/usageAggregates';
import { useUsageAi } from './usage/useUsageAi';
import { UsageAiSection } from './usage/UsageAiSection';
import { UsageTotalsCards } from './usage/UsageTotalsCards';
import { UsageDailyChart } from './usage/UsageDailyChart';
import { UsageVendorCards } from './usage/UsageVendorCards';
import { UsageModelTable } from './usage/UsageModelTable';
import { UsageFailoverTable } from './usage/UsageFailoverTable';

export default function UsagePanel() {
  const [usageDays, setUsageDays] = useState(30);
  // Load LLM usage for the current window plus the latest per-vendor health
  // rows. Runs on mount and whenever `usageDays` changes.
  const { data: usageData, loading, error } = useAdminData(async () => {
    const [usage, healthRows] = await Promise.all([
      adminApi.llmUsage(usageDays),
      adminApi.llmHealthLatest().catch(() => [] as VendorHealthRow[]),
    ]);
    return {
      usage: usage as LlmUsageStats,
      healthLatest: Object.fromEntries(healthRows.map((r) => [r.vendor, r])) as Record<string, VendorHealthRow>,
    };
  }, [usageDays]);
  const llmUsage = usageData?.usage ?? null;
  const vendorHealthLatest: Record<string, VendorHealthRow> = usageData?.healthLatest ?? {};

  // One source of truth for both the vendor-summary cards and the model tables.
  const byVendor = useMemo(() => aggregateByVendor(llmUsage), [llmUsage]);
  const ai = useUsageAi(llmUsage);

  if (loading && !llmUsage) return <AdminLoading />;

  return (
    <>
      <AdminError message={error} />
      {llmUsage && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <UsageAiSection ai={ai} />
          <UsageTotalsCards totals={llmUsage.totals} />
          <UsageDailyChart daily={llmUsage.daily} />
          <UsageVendorCards vendors={byVendor} latest={vendorHealthLatest} />
          <UsageModelTable usage={llmUsage} days={usageDays} onDaysChange={setUsageDays} />
          <UsageFailoverTable failovers={llmUsage.failovers} />
        </div>
      )}
    </>
  );
}

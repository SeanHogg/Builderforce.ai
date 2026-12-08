/**
 * Pure aggregation / ordering helpers for the Platform Admin ▸ Usage tab.
 * No React, no i18n — unit-tested in `usageAggregates.test.ts`.
 */

import type { LlmUsageStats, VendorId } from '@/lib/adminApi';

/** Per-vendor roll-up shown on the vendor summary cards. */
export interface VendorAggregate {
  vendor: VendorId;
  modelCount: number;
  requests: number;
  retries: number;
  streamed: number;
  totalTokens: number;
  failoverCount: number;
}

/** Per-vendor aggregates, busiest vendor first. Empty when there is no usage payload. */
export function aggregateByVendor(usage: LlmUsageStats | null): VendorAggregate[] {
  if (!usage) return [];
  const map = new Map<VendorId, VendorAggregate>();
  const ensure = (v: VendorId): VendorAggregate => {
    let row = map.get(v);
    if (!row) {
      row = { vendor: v, modelCount: 0, requests: 0, retries: 0, streamed: 0, totalTokens: 0, failoverCount: 0 };
      map.set(v, row);
    }
    return row;
  };
  for (const m of usage.byModel) {
    const row = ensure(m.vendor);
    row.modelCount += 1;
    row.requests += m.requests;
    row.retries += m.retries;
    row.streamed += m.streamed_requests;
    row.totalTokens += m.total_tokens;
  }
  for (const f of usage.failovers) {
    ensure(f.vendor).failoverCount += f.count;
  }
  return [...map.values()].sort((a, b) => b.requests - a.requests);
}

/**
 * Sort rows by vendor (alphabetical) then by `metric` descending, so vendor
 * groups appear together visually without a separate <tbody> per vendor.
 */
export function sortByVendorThen<T extends { vendor: string }>(
  rows: readonly T[],
  metric: (row: T) => number,
): T[] {
  return [...rows].sort((a, b) => {
    if (a.vendor !== b.vendor) return a.vendor.localeCompare(b.vendor);
    return metric(b) - metric(a);
  });
}

/** HTTP status the failover table highlights as a rate-limit hit. */
export const RATE_LIMIT_CODE = 429;

/** Sum of failover counts that were upstream rate-limit (429) refusals. */
export function rateLimitHits(failovers: ReadonlyArray<{ errorCode: number; count: number }>): number {
  return failovers.filter((f) => f.errorCode === RATE_LIMIT_CODE).reduce((s, f) => s + f.count, 0);
}

/** Heights (percent, floor 4) for the daily-request bars, scaled to the busiest day in `all`. */
export function dailyBarHeights(
  shown: ReadonlyArray<{ requests: number }>,
  all: ReadonlyArray<{ requests: number }>,
): number[] {
  const maxReq = Math.max(1, ...all.map((x) => x.requests));
  return shown.map((d) => Math.max(4, (d.requests / maxReq) * 100));
}

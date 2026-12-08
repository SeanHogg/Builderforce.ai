import type { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { RATE_LIMIT_CODE } from './usageAggregates';

type T = ReturnType<typeof useTranslations>;
export type FailoverRow = LlmUsageStats['failovers'][number];

const vendorStyle = { textTransform: 'uppercase', fontSize: 11, color: 'var(--text-muted)' } as const;
const byVendor = (a: FailoverRow, b: FailoverRow) => a.vendor.localeCompare(b.vendor) || b.count - a.count;

/** True for the 429 rows, which are highlighted. */
export const isRateLimited = (f: FailoverRow): boolean => f.errorCode === RATE_LIMIT_CODE;

/**
 * The Usage failover-events table as a descriptor for the ONE shared `<Collection>`
 * (read-only, in-memory: `entity: null`). Vendor-first ordering keeps vendor groups together;
 * 429 rows are flagged in the HTTP-code cell.
 */
export function usageFailoverDescriptor(t: T, fmtNum: (n: number) => string): CollectionDescriptor<FailoverRow> {
  const code = (f: FailoverRow) => (
    <span
      title={isRateLimited(f) ? t('usage.rateLimitTooltip') : undefined}
      style={isRateLimited(f) ? { color: 'var(--error-text)', fontWeight: 600 } : undefined}
    >
      {f.errorCode}
    </span>
  );
  return {
    entity: null,
    surfaceKey: 'admin.usage.failovers',
    rowId: (f) => `${f.vendor}-${f.model}-${f.errorCode}`,
    label: (f) => f.model,
    defaultView: 'table',
    defaultSort: { key: 'vendor', dir: 'asc' },
    emptyKey: 'empty',
    columns: [
      { key: 'vendor', header: t('usage.vendor'), compare: byVendor, cell: (f) => <span style={vendorStyle}>{f.vendor}</span> },
      { key: 'model', header: t('usage.model'), compare: (a, b) => a.model.localeCompare(b.model), cell: (f) => f.model },
      { key: 'errorCode', header: t('usage.httpCode'), align: 'end', compare: (a, b) => Number(a.errorCode) - Number(b.errorCode), cell: code },
      { key: 'count', header: t('usage.count'), align: 'end', compare: (a, b) => a.count - b.count, cell: (f) => fmtNum(f.count) },
    ],
    card: (f) => (
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <span style={vendorStyle}>{f.vendor}</span>
        <span>{f.model}</span>
        <span>{code(f)} · {fmtNum(f.count)}</span>
      </div>
    ),
  };
}

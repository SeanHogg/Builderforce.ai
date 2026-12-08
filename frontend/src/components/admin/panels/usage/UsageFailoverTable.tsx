import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import { useAdminFormat } from '../../adminShared';
import { RATE_LIMIT_CODE, rateLimitHits, sortByVendorThen } from './usageAggregates';
import { VENDOR_BREAK_BORDER, VendorCell, startsVendorGroup } from './VendorCell';

/** Failover-events table (vendor-grouped, 429 rows highlighted) with the rate-limit tally. */
export function UsageFailoverTable({ failovers }: { failovers: LlmUsageStats['failovers'] }) {
  const { fmtNum } = useAdminFormat();
  const t = useTranslations('admin');
  // Vendor then count desc — same grouping pattern as the by-model table.
  const rows = useMemo(() => sortByVendorThen(failovers, (f) => f.count), [failovers]);

  return (
    <div>
      <div className="health-label" style={{ marginBottom: 8 }}>
        {t('usage.failoverEvents')}
        {failovers.some((f) => f.errorCode === RATE_LIMIT_CODE) && (
          <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--error-text)', fontWeight: 600 }}>
            {t('usage.rateLimitHits', { count: fmtNum(rateLimitHits(failovers)) })}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-muted" style={{ fontSize: 13 }}>{t('usage.noFailovers')}</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table" style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>{t('usage.vendor')}</th>
                <th>{t('usage.model')}</th>
                <th style={{ textAlign: 'right' }}>{t('usage.httpCode')}</th>
                <th style={{ textAlign: 'right' }}>{t('usage.count')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f, i) => {
                const isVendorBreak = startsVendorGroup(rows, i);
                const limited = f.errorCode === RATE_LIMIT_CODE;
                return (
                  <tr
                    key={`${f.model}-${f.errorCode}-${i}`}
                    style={{
                      ...(limited ? { background: 'var(--error-bg)' } : {}),
                      ...(isVendorBreak && i > 0 ? { borderTop: VENDOR_BREAK_BORDER } : {}),
                    }}
                    title={limited ? t('usage.rateLimitTooltip') : undefined}
                  >
                    <VendorCell vendor={f.vendor} show={isVendorBreak} />
                    <td>{f.model}</td>
                    <td style={{ textAlign: 'right', fontWeight: limited ? 600 : 400 }}>{f.errorCode}</td>
                    <td style={{ textAlign: 'right' }}>{f.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

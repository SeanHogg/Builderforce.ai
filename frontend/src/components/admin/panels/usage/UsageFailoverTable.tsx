import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { useAdminFormat } from '../../adminShared';
import { RATE_LIMIT_CODE, rateLimitHits } from './usageAggregates';
import { usageFailoverDescriptor } from './usageFailoverDescriptor';

/** Failover-events collection (vendor-ordered, 429 rows highlighted) with the rate-limit tally. */
export function UsageFailoverTable({ failovers }: { failovers: LlmUsageStats['failovers'] }) {
  const { fmtNum } = useAdminFormat();
  const t = useTranslations('admin');
  const descriptor = useMemo(() => usageFailoverDescriptor(t, fmtNum), [t, fmtNum]);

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
      {failovers.length === 0 ? (
        <p className="text-muted" style={{ fontSize: 13 }}>{t('usage.noFailovers')}</p>
      ) : (
        <LocalCollection descriptor={descriptor} rows={failovers} />
      )}
    </div>
  );
}

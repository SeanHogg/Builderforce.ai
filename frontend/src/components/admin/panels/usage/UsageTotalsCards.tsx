import React from 'react';
import { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import { useAdminFormat } from '../../adminShared';

/** Headline totals: requests, tokens, model count and (free-tier) spend. */
export function UsageTotalsCards({ totals }: { totals: LlmUsageStats['totals'] }) {
  const { fmtNum } = useAdminFormat();
  const t = useTranslations('admin');
  return (
    <div className="health-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
      <div className="health-card">
        <div className="health-label">{t('usage.requests')}</div>
        <div className="health-value">{fmtNum(totals.requests)}</div>
      </div>
      <div className="health-card">
        <div className="health-label">{t('usage.totalTokens')}</div>
        <div className="health-value">{fmtNum(totals.totalTokens)}</div>
      </div>
      <div className="health-card">
        <div className="health-label">{t('usage.models')}</div>
        <div className="health-value">{totals.modelCount}</div>
      </div>
      <div className="health-card">
        <div className="health-label">{t('usage.spend')}</div>
        <div className="health-value">$0</div>
        <div style={{ fontSize: 12 }}>{t('usage.freeTier')}</div>
      </div>
    </div>
  );
}

import React from 'react';
import { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import { dailyBarHeights } from './usageAggregates';

const WINDOW_BARS = 30;

/** Daily-request bar chart for the last 30 days of the window. */
export function UsageDailyChart({ daily }: { daily: LlmUsageStats['daily'] }) {
  const t = useTranslations('admin');
  if (daily.length === 0) return null;
  const shown = daily.slice(-WINDOW_BARS);
  const heights = dailyBarHeights(shown, daily);
  return (
    <div>
      <div className="health-label" style={{ marginBottom: 8 }}>{t('usage.dailyRequests')}</div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, minHeight: 120 }}>
        {shown.map((d, i) => (
          <div
            key={d.day}
            title={t('usage.dailyBarTooltip', { day: d.day, requests: d.requests })}
            style={{
              flex: 1,
              minWidth: 8,
              height: `${heights[i]}%`,
              background: 'var(--accent)',
              borderRadius: 'var(--radius-sm)',
            }}
          />
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>
        <span>{daily[daily.length - WINDOW_BARS]?.day ?? ''}</span>
        <span>{daily[daily.length - 1]?.day ?? ''}</span>
      </div>
    </div>
  );
}

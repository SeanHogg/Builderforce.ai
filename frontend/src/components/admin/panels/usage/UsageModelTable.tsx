import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import { Select } from '@/components/Select';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { useAdminFormat } from '../../adminShared';
import { modelSearchText, usageModelDescriptor, usageModelTotals } from './usageModelDescriptor';

const WINDOW_OPTIONS = [7, 14, 30, 60, 90];

/** By-model usage collection (vendor-ordered) with the window selector and totals strip. */
export function UsageModelTable({
  usage,
  days,
  onDaysChange,
}: {
  usage: LlmUsageStats;
  days: number;
  onDaysChange: (days: number) => void;
}) {
  const { fmtNum } = useAdminFormat();
  const t = useTranslations('admin');
  const descriptor = useMemo(() => usageModelDescriptor(t, fmtNum), [t, fmtNum]);
  const { byModel } = usage;
  const totalStrip = usageModelTotals(t, usage);

  return (
    <div>
      <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="text-muted" style={{ fontSize: 14 }}>{t('usage.byModelLast')}</span>
        <Select
          value={days}
          // Changing the window re-runs the useAdminData load (deps: usageDays).
          onChange={(e) => onDaysChange(Number(e.target.value))}
          className="admin-select"
        >
          {WINDOW_OPTIONS.map((d) => (
            <option key={d} value={d}>{t('usage.daysOption', { d })}</option>
          ))}
        </Select>
      </div>
      {byModel.length === 0 ? (
        <p className="text-muted" style={{ padding: 24 }}>{t('usage.noUsage')}</p>
      ) : (
        <>
          <LocalCollection descriptor={descriptor} rows={byModel} searchText={modelSearchText} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 8, fontWeight: 600 }}>
            <span>{t('usage.total')}</span>
            {totalStrip.map(([label, value]) => (
              <span key={label}><span className="text-muted" style={{ fontWeight: 400 }}>{label}: </span>{fmtNum(value)}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

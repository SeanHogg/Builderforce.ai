import React, { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { LlmUsageStats } from '@/lib/adminApi';
import { Select } from '@/components/Select';
import { useAdminFormat } from '../../adminShared';
import { sortByVendorThen } from './usageAggregates';
import { VENDOR_BREAK_BORDER, VendorCell, startsVendorGroup } from './VendorCell';

const WINDOW_OPTIONS = [7, 14, 30, 60, 90];
const RIGHT = { textAlign: 'right' } as const;

/** By-model usage table (vendor-grouped) with the window selector and totals footer. */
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
  // Vendor (alphabetical) then requests desc, so vendor groups sit together.
  const rows = useMemo(() => sortByVendorThen(usage.byModel, (m) => m.requests), [usage]);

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
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('usage.vendor')}</th>
              <th>{t('usage.model')}</th>
              <th style={RIGHT}>{t('usage.requests')}</th>
              <th style={RIGHT}>{t('usage.retries')}</th>
              <th style={RIGHT}>{t('usage.streamed')}</th>
              <th style={RIGHT}>{t('usage.promptTokens')}</th>
              <th style={RIGHT}>{t('usage.completionTokens')}</th>
              <th style={RIGHT}>{t('usage.totalTokens')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="text-muted" style={{ padding: 24 }}>{t('usage.noUsage')}</td></tr>
            ) : (
              rows.map((m, i) => {
                const isVendorBreak = startsVendorGroup(rows, i);
                return (
                  <tr key={m.model} style={isVendorBreak && i > 0 ? { borderTop: VENDOR_BREAK_BORDER } : undefined}>
                    <VendorCell vendor={m.vendor} show={isVendorBreak} />
                    <td>{m.model}</td>
                    <td style={RIGHT}>{fmtNum(m.requests)}</td>
                    <td style={RIGHT}>{fmtNum(m.retries)}</td>
                    <td style={RIGHT}>{fmtNum(m.streamed_requests)}</td>
                    <td style={RIGHT}>{fmtNum(m.prompt_tokens)}</td>
                    <td style={RIGHT}>{fmtNum(m.completion_tokens)}</td>
                    <td style={RIGHT}>{fmtNum(m.total_tokens)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            {usage.byModel.length > 0 && (
              <tr style={{ fontWeight: 600 }}>
                <td></td>
                <td>{t('usage.total')}</td>
                <td style={RIGHT}>{fmtNum(usage.totals.requests)}</td>
                <td style={RIGHT}>{fmtNum(usage.byModel.reduce((s, m) => s + m.retries, 0))}</td>
                <td style={RIGHT}>{fmtNum(usage.byModel.reduce((s, m) => s + m.streamed_requests, 0))}</td>
                <td style={RIGHT}>{fmtNum(usage.totals.promptTokens)}</td>
                <td style={RIGHT}>{fmtNum(usage.totals.completionTokens)}</td>
                <td style={RIGHT}>{fmtNum(usage.totals.totalTokens)}</td>
              </tr>
            )}
          </tfoot>
        </table>
      </div>
    </div>
  );
}

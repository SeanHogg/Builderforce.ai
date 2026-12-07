/** Costs: the month's revenue from actual charges against what serving the workspace cost. */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { AdminError, AdminLoading, useAdminData } from '../adminShared';
import { adminTenantDetailApi, type TenantMarginReport } from '@/lib/adminTenantDetailApi';
import { channelKey } from './tenantDetailLabels';

const thisMonth = (): string => new Date().toISOString().slice(0, 7);
/** A statement, not a collection of records: label and amount, totals in bold. */
const line = { margin: 0, textAlign: 'end' as const, fontVariantNumeric: 'tabular-nums' };
const total = { fontWeight: 700 };

export default function TenantCostsTab({ tenantId }: { tenantId: number }) {
  const t = useTranslations('admin.tenantDetail.costs');
  const label = useTranslations('admin.tenantDetail');
  const fmt = useFormat();
  const [month, setMonth] = useState(thisMonth);
  const { data, loading, error } = useAdminData<TenantMarginReport>(() => adminTenantDetailApi.margin(tenantId, month), [tenantId, month]);
  const money = (cents: number) => fmt.money(cents / 100, 'USD');

  const lines = (report: TenantMarginReport): Array<[string, number, string]> => [
    ...report.aiCostByChannel.map((line): [string, number, string] => [t('aiCost', { channel: label(channelKey(line.channel)) }), line.costCents, `ai-${line.channel}`]),
    [t('container', { minutes: fmt.number(report.containerMinutes) }), report.margin.containerCostCents, 'container'],
    [t('storage', { size: fmt.number(report.storageBytes / 1_000_000, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 }) }), report.margin.storageCostCents, 'storage'],
    [t('fees', { count: fmt.number(report.revenue.chargeCount) }), report.margin.paymentFeeCents, 'fees'],
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label className="ui-text-small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {t('month')}
        <input type="month" className="admin-select" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </label>
      {loading && !data ? <AdminLoading /> : error && !data ? <AdminError message={error} /> : data && (
        <>
          {!data.stripeAvailable && <p className="text-muted ui-text-small">{t('stripeUnavailable')}</p>}
          {data.costOnly && <p className="ui-text-small" data-testid="costs-cost-only">{t('costOnly')}</p>}
          <dl className="ui-text-small" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '6px 16px', margin: 0 }}>
            {!data.costOnly && (
              <>
                <dt>{t('charged', { count: fmt.number(data.revenue.chargeCount) })}</dt><dd style={line}>{money(data.revenue.chargedCents)}</dd>
                <dt>{t('refunds')}</dt><dd style={line}>{money(-data.revenue.refundedCents)}</dd>
                <dt style={total}>{t('netRevenue')}</dt><dd style={{ ...line, ...total }}>{money(data.revenue.netCents)}</dd>
              </>
            )}
            {lines(data).map(([text, cents, key]) => (
              <div key={key} data-testid={`cost-${key}`} style={{ display: 'contents' }}><dt>{text}</dt><dd style={line}>{money(cents)}</dd></div>
            ))}
            <dt style={total}>{t('totalCost')}</dt><dd style={{ ...line, ...total }}>{money(data.margin.costCents)}</dd>
            {!data.costOnly && (
              <div data-testid="costs-margin" style={{ display: 'contents' }}>
                <dt style={total}>{t('margin')}</dt>
                <dd style={{ ...line, ...total, color: data.margin.marginPct != null && data.margin.marginPct < data.targetPct ? 'var(--warning)' : undefined }}>
                  {data.margin.marginPct == null ? t('noMargin') : fmt.percent(data.margin.marginPct / 100, 1)}
                  {data.margin.marginPct != null && data.margin.marginPct < data.targetPct && (
                    <span className="badge badge-warning" style={{ marginInlineStart: 6 }}>{t('belowTarget', { pct: fmt.percent(data.targetPct / 100, 0) })}</span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </>
      )}
    </div>
  );
}

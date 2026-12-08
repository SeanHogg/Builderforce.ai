/**
 * THE sales report, rendered once.
 *
 * An associate reading their own week and the platform owner reading the whole
 * programme are looking at the same four things in the same order, so they look
 * at the same component. The ONLY difference is population, and that arrives as
 * data (`report.associateUserId` set or null, `report.associates` empty or not)
 * rather than as a `variant` prop — a prop would be the seam along which "an
 * admin's conversion rate" quietly became a different number from "a rep's".
 *
 * The four bands, in the order a revenue leader asks for them:
 *   1. Did we win?          → the window tiles.
 *   2. Will we win next?    → the funnel, and how much of it is stalled.
 *   3. Is the motion healthy? → conversion rate and days-to-convert, which move
 *                             before revenue does.
 *   4. Who needs help?      → the leaderboard (aggregate view only; it renders
 *                             nothing in a rep's own report because there is
 *                             nobody else in it).
 */

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BarChart } from '@/components/charts/BarChart';
import { SALES_REPORT_WINDOWS, type SalesReport, type SalesReportWindow } from '@/lib/salesApi';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { numberFormatFor } from '@/i18n/format';

const cardStyle: React.CSSProperties = {
  background: 'var(--bg-base)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-lg)',
  padding: 16,
};

const captionStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-eyebrow)', fontWeight: 700, letterSpacing: '.08em',
  textTransform: 'uppercase', color: 'var(--text-muted)', margin: '0 0 10px',
};

export interface SalesReportViewProps {
  report: SalesReport;
  /** Which window the tiles headline. The rest stay visible as context. */
  window?: SalesReportWindow;
  onWindowChange?: (next: SalesReportWindow) => void;
  /** Called when a leaderboard row is chosen — the aggregate view's drill-down. */
  onSelectAssociate?: (associateUserId: string) => void;
}

export function SalesReportView({ report, window = 'month', onWindowChange, onSelectAssociate }: SalesReportViewProps) {
  const { formatCents } = useMoneyFormat();
  const t = useTranslations('salesHub.report');
  const locale = useLocale();

  // ONE cents formatter, shared with every other money surface — see `formatCents`.
  const money = useMemo(
    () => (cents: number) => formatCents(cents, { locale, maximumFractionDigits: 0 }),
    [locale],
  );
  const number = useMemo(() => (value: number) => numberFormatFor(locale).format(value), [locale]);

  const current = report.windows.find((row) => row.window === window) ?? report.windows[0];

  const tiles = current ? [
    { key: 'signups', label: t('signups'), value: number(current.signups) },
    { key: 'conversions', label: t('conversions'), value: number(current.conversions) },
    { key: 'rate', label: t('conversionRate'), value: `${current.conversionRatePercent}%` },
    { key: 'revenue', label: t('revenue'), value: money(current.revenueCents) },
    { key: 'commission', label: t('commission'), value: money(current.commissionCents) },
    {
      key: 'speed',
      label: t('daysToConvert'),
      // `null` is "nothing converted in this window", which is a real answer and
      // not a zero — printing 0 days would claim instant conversions.
      value: current.averageDaysToConvert == null ? '—' : t('days', { days: current.averageDaysToConvert }),
    },
  ] : [];

  // A stage is a server value, so the catalog may not have caught up with a new
  // one — `t.has` is what keeps an unknown stage readable instead of printing a
  // missing-key marker into a revenue report.
  const funnel = report.funnel.map((row) => ({
    key: row.stage,
    label: t.has(`stage.${row.stage}`) ? t(`stage.${row.stage}`) : row.stage,
    value: row.count,
  }));

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {/* 1 — did we win? */}
      <section style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <p style={{ ...captionStyle, margin: 0 }}>{t('resultsTitle')}</p>
          <div className="ui-index" data-orientation="horizontal" role="group" aria-label={t('windowLabel')} style={{ margin: 0, paddingBottom: 0 }}>
            {SALES_REPORT_WINDOWS.map((option) => (
              <button
                key={option}
                type="button"
                className="ui-index__item"
                aria-current={option === window ? 'page' : undefined}
                onClick={() => onWindowChange?.(option)}
                style={{ cursor: onWindowChange ? 'pointer' : 'default' }}
              >
                {t(`window.${option}`)}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 12 }}>
          {tiles.map((tile) => (
            <div key={tile.key}>
              <div style={{ fontSize: 'var(--font-size-section)', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.15 }}>{tile.value}</div>
              <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', marginTop: 2 }}>{tile.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 1b — will we hit the number? The one question the tiles above cannot
          answer, because a total with no target is a fact with no verdict.
          Self-hiding: no goal set means there is nothing to be measured against,
          and drawing an empty meter would invent a target of zero. */}
      {report.quota.goalCents > 0 && (
        <section style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <p style={{ ...captionStyle, margin: 0 }}>{t('quotaTitle', { window: t(`window.${report.quota.window}`) })}</p>
            <span style={{ fontSize: 'var(--font-size-body)', color: 'var(--text-muted)' }}>
              {money(report.quota.attainedCents)} / {money(report.quota.goalCents)}
            </span>
          </div>
          {/* TWO bands on one track, not one.
              Booked revenue is solid; weighted pipeline expected to land in this window is
              hatched behind it. A single bar summing the two would say a quarter is 90%
              done when half of that is a forecast — which is exactly how a quota meter
              reads green in a quarter that misses. The `meter` still reports ATTAINED as
              its value, because that is the fact; the projection is reported in the
              sentence beneath, where a screen reader gets it with its qualifier attached. */}
          <div
            role="meter"
            aria-valuenow={report.quota.attainmentPercent ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('quotaTitle', { window: t(`window.${report.quota.window}`) })}
            style={{ marginTop: 10, height: 10, borderRadius: 'var(--radius-full)', background: 'var(--surface-sunken)', overflow: 'hidden', display: 'flex' }}
          >
            <div style={{
              // Capped at 100% so 240% attainment does not overflow the track —
              // the figure beside it still tells the whole truth.
              width: `${Math.min(100, report.quota.attainmentPercent ?? 0)}%`,
              height: '100%',
              background: (report.quota.attainmentPercent ?? 0) >= 100 ? 'var(--success)' : 'var(--coral-bright)',
            }} />
            <div style={{
              // The forecast band takes whatever the booked band left, never more.
              width: `${Math.max(0, Math.min(100, report.quota.projectedPercent ?? 0) - Math.min(100, report.quota.attainmentPercent ?? 0))}%`,
              height: '100%',
              background: 'repeating-linear-gradient(45deg, var(--coral-bright) 0 3px, transparent 3px 6px)',
              opacity: 0.7,
            }} />
          </div>
          <p style={{ fontSize: 'var(--font-size-body)', color: 'var(--text-muted)', margin: '8px 0 0' }}>
            {t('quotaAttainment', { percent: report.quota.attainmentPercent ?? 0 })}
            {report.quota.forecastCents > 0 && (
              <> · {t('quotaProjected', {
                percent: report.quota.projectedPercent ?? 0,
                amount: money(report.quota.forecastCents),
              })}</>
            )}
          </p>
          {/* The number a forecast should never be read without. A weighted pipeline
              computed over deals nobody priced is arithmetic over absent data, and saying
              so beside it is the difference between a forecast and a guess. */}
          {report.pipeline.unpricedCount > 0 && (
            <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: '4px 0 0' }}>
              {t('pipelineUnpriced', { count: report.pipeline.unpricedCount, total: report.pipeline.openCount })}
            </p>
          )}
        </section>
      )}

      {/* 1c — the open pipeline itself, by stage. `goalCents` gates the meter above
          because a target is what turns a total into a verdict; this section is gated on
          there being any open pipeline at all, because that is what it draws. */}
      {report.pipeline.openCount > 0 && (
        <section style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <p style={{ ...captionStyle, margin: 0 }}>{t('pipelineTitle')}</p>
            <span style={{ fontSize: 'var(--font-size-body)', color: 'var(--text-muted)' }}>
              {t('pipelineHeadline', {
                weighted: money(report.pipeline.weightedCents),
                open: money(report.pipeline.openValueCents),
                count: report.pipeline.openCount,
              })}
            </span>
          </div>
          <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 6 }}>
            {report.pipeline.stages.map((stage) => (
              <li key={stage.stage} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 1fr) auto', gap: 12, alignItems: 'baseline' }}>
                <span style={{ color: 'var(--text-primary)' }}>
                  {t.has(`stage.${stage.stage}`) ? t(`stage.${stage.stage}`) : stage.stage}
                  <span style={{ color: 'var(--text-muted)' }}> · {stage.count}</span>
                </span>
                <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {money(stage.weightedCents)} / {money(stage.valueCents)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 2 — will we win next? */}
      <section style={cardStyle}>
        <p style={captionStyle}>{t('funnelTitle')}</p>
        {funnel.length === 0 ? (
          <p style={{ fontSize: 'var(--font-size-body)', color: 'var(--text-muted)', margin: 0 }}>{t('funnelEmpty')}</p>
        ) : (
          <BarChart data={funnel} ariaLabel={t('funnelTitle')} formatValue={(value) => number(value)} labelWidth={110} />
        )}
        <p style={{ fontSize: 'var(--font-size-body)', color: report.stalledContacts > 0 ? 'var(--coral-bright)' : 'var(--text-muted)', margin: '12px 0 0' }}>
          {report.stalledContacts > 0 ? t('stalled', { count: report.stalledContacts }) : t('noStalled')}
        </p>
      </section>

      {/* 4 — who needs help? Self-hiding: a rep's own report has no leaderboard. */}
      {report.associates.length > 0 && (
        <section style={cardStyle}>
          <p style={captionStyle}>{t('leaderboardTitle')}</p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-body)', minWidth: 520 }}>
              <thead>
                <tr>
                  {[t('colAssociate'), t('colSignups'), t('colConversions'), t('colRevenue'), t('colCommission')].map((heading, index) => (
                    <th
                      key={heading}
                      style={{ textAlign: index === 0 ? 'left' : 'right', padding: '6px 10px 6px 0', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.associates.map((line) => (
                  <tr key={line.associateUserId} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '8px 10px 8px 0' }}>
                      {onSelectAssociate ? (
                        <button
                          type="button"
                          onClick={() => onSelectAssociate(line.associateUserId)}
                          style={{ background: 'none', border: 'none', padding: 0, color: 'var(--coral-bright)', fontWeight: 650, cursor: 'pointer', textAlign: 'left' }}
                        >
                          {line.name || line.email}
                        </button>
                      ) : (line.name || line.email)}
                    </td>
                    <td style={{ padding: '8px 10px 8px 0', textAlign: 'right' }}>{number(line.signups)}</td>
                    <td style={{ padding: '8px 10px 8px 0', textAlign: 'right' }}>{number(line.conversions)}</td>
                    <td style={{ padding: '8px 10px 8px 0', textAlign: 'right' }}>{money(line.revenueCents)}</td>
                    <td style={{ padding: '8px 10px 8px 0', textAlign: 'right', fontWeight: 650, color: 'var(--text-primary)' }}>{money(line.commissionCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export default SalesReportView;

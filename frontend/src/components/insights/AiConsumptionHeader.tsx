import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { usePlanName } from '@/lib/usePlanName';
import { useConsumption } from '@/lib/useConsumption';
import { TrendChart } from '@/components/charts/TrendChart';
import { colorAt } from '@/components/charts/chartColors';
import { pct } from './format';
import { useMoneyFormat } from '@/lib/useMoneyFormat';

/**
 * AI consumption hero for the /insights/ai hub — the headline answer to "how many
 * AI credits have we spent this month?". Reads the SAME cached, all-members
 * consumption snapshot as the sidebar <UsageMeter/> and the dashboard
 * <AiUsageCard/> (via the shared useConsumption hook), so it never fires a
 * manager-gated insights read and never 403s. Self-gating per the DRY rule: it
 * renders nothing until there's a tenant session with an ai_credits meter.
 *
 * The hub previously surfaced productivity/efficiency scores but NOT the raw
 * token count — this card makes the spend the first thing you see, with a
 * month-to-date daily trend.
 *
 * FRAMELESS by design: it is registered as a widget (`ai-hub.consumption`) and the
 * WidgetCard chrome supplies the frame/title/pin, so a user can pin the token
 * headline onto any dashboard or canvas without it arriving in a second box.
 */
export function AiConsumptionHeader() {
  const { formatCredits } = useMoneyFormat();
  const t = useTranslations('insights.aihub.consumption');
  const planName = usePlanName();
  const snapshot = useConsumption();
  const meter = snapshot?.meters.find((m) => m.key === 'ai_credits');

  // Build dated x-labels from the billing-period start (one entry per elapsed day).
  const labels = useMemo(() => {
    if (!snapshot || !meter?.trend?.length) return [];
    const start = new Date(snapshot.period.start);
    const fmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
    return meter.trend.map((_, i) => fmt.format(new Date(start.getTime() + i * 86_400_000)));
  }, [snapshot, meter]);

  if (!snapshot || !meter) return null;

  const color = colorAt(1); // brand blue — matches the AiUsageCard accent
  const hasTrend = (meter.trend?.length ?? 0) > 1 && (meter.trend ?? []).some((v) => v > 0);

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'stretch' }}>
        {/* Headline figures */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 200, flex: '0 0 auto' }}>
          <div>
            <div style={{ fontSize: 'var(--font-size-eyebrow)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' }}>
              {t('title')}
            </div>
            <div style={{ fontSize: 'var(--font-size-hero)', fontWeight: 800, lineHeight: 1.05, color }}>
              {formatCredits(meter.used)}
            </div>
            <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)' }}>
              {meter.unlimited
                ? t('thisMonth')
                : t('ofPlan', { percent: pct(meter.percentUsed), limit: formatCredits(meter.limit) })}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <MiniStat label={t('used')} value={formatCredits(meter.used)} />
            {!meter.unlimited && <MiniStat label={t('remaining')} value={formatCredits(Math.max(0, meter.remaining))} />}
            <MiniStat label={t('plan')} value={planName(snapshot.plan.effective)} />
          </div>
        </div>

        {/* Month-to-date daily trend */}
        <div style={{ flex: 1, minWidth: 260 }}>
          {hasTrend ? (
            <TrendChart
              labels={labels}
              series={[{ key: 'tokens', label: t('title'), values: meter.trend ?? [], color }]}
              height={150}
              area
              formatValue={(v) => formatCredits(v)}
              ariaLabel={t('trendAria')}
            />
          ) : (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 'var(--font-size-small)' }}>
              {t('noTrend')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', fontWeight: 600 }}>{label}</span>
      <span style={{ fontSize: 'var(--font-size-card-title)', fontWeight: 700, color: 'var(--text-primary)' }}>{value}</span>
    </div>
  );
}

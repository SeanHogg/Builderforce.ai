import { CANVAS_APPS_LIBRARY_PATH } from '@/lib/canvas/canvasHost';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { meterDefinition, type MeterKey, type MeterSnapshot, type MeterUnitKind } from '@builderforce/consumption-contract';
import { useConsumption } from '@/lib/useConsumption';
import { Sparkline } from '@/components/charts/Sparkline';
import { formatCredits } from '@/lib/canvasMoney';
import { formatCompact } from '@/i18n/format';
import { usePlanSummary } from '@/lib/usePlanSummary';

/**
 * Sidebar consumption meter — the collapsible "USAGE" section, one card PER metered
 * resource (AI credits, data, …) showing month-to-date use vs the plan allowance,
 * a fill bar, "X% used", and a "See plans" link. Visible to ALL members
 * (consumption is transparent; we cap processing, never visibility).
 *
 * Self-gating per the DRY rule: it decides its own visibility — renders nothing
 * until there's a tenant session and a successful fetch. Each meter is the SAME
 * card component, driven by the snapshot, so adding a meter server-side lights up
 * here with no new UI.
 *
 * Each card's TITLE deep-links to the configuration / key entry point that governs
 * that resource (see METER_PRESENTATION) — credits → API keys, cloud runs → the IDE,
 * data → integrations, errors → the quality collectors, outbound fetches → the finance
 * report — while its trend chart drills into the matching Insights report and "See plans"
 * routes to billing. The whole section is COLLAPSED by default so the meters stay out
 * of the way of navigation; the header toggle expands it, persisted so a member who
 * opens it keeps it open.
 */

const COLLAPSE_STORAGE_KEY = 'bf.usageMeter.collapsed';

/** Decimal byte steps, largest first. */
const BYTE_STEPS: ReadonlyArray<readonly [number, string]> = [[1_000_000_000, ' GB'], [1_000_000, ' MB'], [1_000, ' KB']];

/** Per-unit-kind short format (the kind comes from the registry). Unit symbols (K/M/MB/GB) are universal, left literal. */
function formatAmount(unitKind: MeterUnitKind, n: number, locale: string): string {
  if (n < 0) return '∞';
  // Credits are whole units the person spends and compares to a price, so they are never abbreviated.
  if (unitKind === 'credits') return formatCredits(n, { locale });
  if (unitKind === 'bytes') {
    const step = BYTE_STEPS.find(([min]) => n >= min);
    if (!step) return `${n} B`;
    const value = n / step[0];
    return `${Number.isInteger(value) ? value : value.toFixed(1)}${step[1]}`;
  }
  return formatCompact(n, locale);
}

/** Bar colour escalates as the allowance fills — neutral → amber → red. */
function barColor(percent: number): string {
  if (percent >= 100) return 'var(--danger)';
  if (percent >= 80) return 'var(--warning)';
  return 'var(--coral-bright)';
}

/**
 * Everything presentation needs to know about ONE meter, in one place.
 *
 * This was three parallel `Record<MeterKey, …>`s — icon, config href, insight
 * href — which meant adding a meter was three edits that nothing forced you to
 * make together, and missing one produced `undefined` rather than a type error.
 * That is exactly how a since-retired meter (emitted by an older API, absent from all
 * three) reached `<Link href={undefined}>` and crashed the expanded panel.
 *
 * `configHref` is the configuration / key entry point that governs the resource;
 * `insightHref` is the Insights report its trend chart drills into.
 */
interface MeterPresentation {
  icon: string;
  configHref: string;
  insightHref: string;
}

const METER_PRESENTATION: Record<MeterKey, MeterPresentation> = {
  ai_credits: { icon: '⚡', configHref: '/settings/api-keys', insightHref: '/insights/ai' },
  container_minutes: { icon: '☁️', configHref: CANVAS_APPS_LIBRARY_PATH, insightHref: '/insights/finance' },
  cloud_runs: { icon: '☁️', configHref: CANVAS_APPS_LIBRARY_PATH, insightHref: '/insights/finance' },
  ingestion: { icon: '🗄', configHref: '/settings/integrations', insightHref: '/insights/finance' },
  data_storage: { icon: '💾', configHref: '/settings/billing', insightHref: '/insights/finance' },
  error_events: { icon: '🐞', configHref: '/quality?tab=collectors', insightHref: '/quality' },
  outbound_fetches: { icon: '🌐', configHref: '/insights/finance', insightHref: '/insights/finance' },
  feedback_submissions: { icon: '💬', configHref: '/quality?tab=feedback', insightHref: '/quality?tab=feedback' },
  replay_recordings: { icon: '🎞', configHref: '/apps/insights', insightHref: '/apps/insights' },
};

/**
 * The API and this app deploy separately, so the server can emit a meter this
 * build has never heard of. That is a routine version skew, not an error state:
 * the number is still true and still worth showing, so an unknown meter renders
 * as a plain card — no icon, no deep links, its raw key as the name — instead of
 * taking the whole panel down with it.
 */
function meterPresentation(key: string): MeterPresentation | undefined {
  return (METER_PRESENTATION as Record<string, MeterPresentation | undefined>)[key];
}

/** One card-title typography, whether or not the meter has somewhere to link. */
const meterTitleStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 'var(--font-size-card-title)',
  fontWeight: 600,
  color: 'var(--text-primary, var(--fg))',
};

/**
 * A meter this card can draw: a registry meter off the wire, or a scoped total the caller builds
 * (the provider grid's token usage). The key and unit are open strings because an unknown meter
 * degrades to a plain card (see {@link meterPresentation}) rather than failing.
 */
export type MeterCardInput = Omit<MeterSnapshot, 'key' | 'unit'> & { key: string; unit: string };

/**
 * A labelled link to where a meter is configured or reported, or — for a meter this build has no
 * destination for — the same content in a plain element, so the card never renders a dead link.
 */
function MeterLink({ href, label, className, style, fallback, children }: {
  href: string | undefined;
  label: string;
  className: string;
  style: React.CSSProperties;
  fallback: 'span' | 'div';
  children: React.ReactNode;
}) {
  if (href) return <Link href={href} className={className} aria-label={label} title={label} style={style}>{children}</Link>;
  const Plain = fallback;
  return <Plain style={fallback === 'span' ? meterTitleStyle : style}>{children}</Plain>;
}

export function ConsumptionMeterCard({
  meter, isFree, title, usageOnly = false, periodLabel,
}: {
  meter: MeterCardInput;
  isFree: boolean;
  /** Optional scoped title, e.g. "Errors · Web app". */
  title?: string;
  /** Compact amount-only treatment for a scoped meter with no separate quota. */
  usageOnly?: boolean;
  /** Optional window shown by the compact treatment, e.g. "Last 30 days". */
  periodLabel?: string;
}) {
  const t = useTranslations('usageMeter');
  const locale = useLocale();
  // The registry names the card (full catalog path) and says how its amounts read.
  const tCatalog = useTranslations();
  const { percentUsed, unlimited } = meter;
  const definition = meterDefinition(meter.key);
  const unit: MeterUnitKind = definition?.unitKind ?? 'count';

  const amount = formatAmount(unit, meter.limit, locale);
  const allowanceLabel = unlimited
    ? t('unlimited')
    : isFree
    ? t('freePerMo', { amount })
    : t('perMo', { amount });
  const presentation = meterPresentation(meter.key);
  // Same skew rule as the presentation lookup: an unnamed meter shows its raw
  // key rather than throwing on a catalog miss.
  const meterKeyLabel = definition && tCatalog.has(definition.labelKey as never) ? tCatalog(definition.labelKey as never) : meter.key;
  const meterName = title ?? meterKeyLabel;

  if (usageOnly) {
    return (
      <div
        style={{
          minWidth: 112,
          padding: '9px 11px',
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-subtle, var(--border))',
        }}
      >
        <div style={{ fontSize: 10.5, fontWeight: 650, color: 'var(--text-muted, var(--muted))', whiteSpace: 'nowrap' }}>
          {meterName}
        </div>
        <div style={{ marginTop: 2, fontSize: 15, fontWeight: 750, color: 'var(--text-primary, var(--fg))', whiteSpace: 'nowrap' }}>
          {formatAmount(unit, meter.used, locale)}
        </div>
        <div style={{ marginTop: 1, fontSize: 10.5, color: 'var(--text-muted, var(--muted))', whiteSpace: 'nowrap' }}>
          {periodLabel ?? t('usedAmount', { amount: '' }).trim()}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        background: 'var(--bg-base)',
        border: '1px solid var(--border-subtle, var(--border))',
        borderRadius: 'var(--radius-lg)',
        padding: 12,
        marginBottom: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        {/* The title routes to the configuration / key entry point for this
            resource — as plain text for a meter this build doesn't know, since
            there is no entry point to route to. */}
        <MeterLink
          href={presentation?.configHref}
          label={t('configure', { meter: meterName })}
          className="usage-meter-title-link"
          style={{ ...meterTitleStyle, textDecoration: 'none' }}
          fallback="span"
        >
          {presentation && <span aria-hidden style={{ fontSize: '1rem' }}>{presentation.icon}</span>}
          {meterName}
        </MeterLink>
        <span style={{ fontSize: 12, color: 'var(--text-secondary, var(--muted))', textAlign: 'right' }}>
          {allowanceLabel}
        </span>
      </div>

      <div
        style={{
          height: 6,
          borderRadius: 'var(--radius-sm)',
          background: 'var(--bg-elevated)',
          overflow: 'hidden',
          margin: '10px 0 8px',
        }}
      >
        <div
          style={{
            width: unlimited ? '0%' : `${percentUsed}%`,
            height: '100%',
            background: barColor(percentUsed),
            borderRadius: 'var(--radius-sm)',
            transition: 'width 0.3s, background 0.3s',
          }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted, var(--muted))' }}>
          {unlimited ? t('usedAmount', { amount: formatAmount(unit, meter.used, locale) }) : t('percentUsed', { percent: percentUsed })}
        </span>
        <Link href="/pricing" className="usage-meter-link" style={{ fontSize: 12, fontWeight: 500, color: 'var(--coral-bright)' }}>
          {isFree ? t('seePlans') : t('manage')} →
        </Link>
      </div>

      {meter.trend && meter.trend.length > 1 && meter.trend.some((v) => v > 0) && (
        // The trend is still true without a report to open it in, so it degrades to a plain block.
        <MeterLink
          href={presentation?.insightHref}
          label={t('openReport', { meter: meterName })}
          className="usage-meter-chart-link"
          style={{ display: 'block', marginTop: 8, cursor: presentation ? 'pointer' : undefined }}
          fallback="div"
        >
          <Sparkline values={meter.trend} width={220} height={26} color={barColor(percentUsed)} ariaLabel={t('trendAria')} />
        </MeterLink>
      )}
    </div>
  );
}

export default function UsageMeter() {
  const t = useTranslations('usageMeter');
  const snapshot = useConsumption();
  const isFree = usePlanSummary()?.isFree ?? false;

  // Collapsed by default so the meters don't crowd the navigation; a member who
  // opens the section keeps it open across sessions. Initialise collapsed
  // (SSR-safe), then hydrate from localStorage on mount — only an explicit '0'
  // (the member expanded it) overrides the default.
  const [collapsed, setCollapsed] = useState(true);
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_STORAGE_KEY) !== '0');
    } catch {
      /* storage unavailable — stay collapsed */
    }
  }, []);

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* storage unavailable — in-memory only */
      }
      return next;
    });
  };

  // Self-gate: nothing to show until we have a tenant session and data.
  if (!snapshot || snapshot.meters.length === 0) return null;

  return (
    <div className="usage-meter">
      <button
        type="button"
        className="usage-meter-head"
        onClick={toggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? t('expandSection') : t('collapseSection')}
        title={collapsed ? t('expandSection') : t('collapseSection')}
      >
        <span className="nav-section-label" style={{ padding: 0, margin: 0 }}>{t('title')}</span>
        <svg
          width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          style={{ transform: collapsed ? 'rotate(-90deg)' : 'none', transition: 'transform 0.2s ease', flexShrink: 0 }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {!collapsed && snapshot.meters.map((meter) => (
        <ConsumptionMeterCard key={meter.key} meter={meter} isFree={isFree} />
      ))}
    </div>
  );
}

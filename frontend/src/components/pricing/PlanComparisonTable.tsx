import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { PlanTier } from '@builderforce/spend-contract';
import { Icon } from '@/components/ui/Icon';
import { useFormat } from '@/i18n/useFormat';
import type { Formatter } from '@/i18n/format';
import { buildComparisonRows, type ComparisonCell } from '@/lib/planComparisonRows';
import type { PricingContractPlan, PricingCreditExamples } from '@/lib/pricingContract';
import styles from './PlanComparisonTable.module.css';

export interface PlanComparisonColumn {
  tier: PlanTier;
  name: string;
  /** Already-formatted price line for the header. */
  priceLabel: string;
  /** Optional second header line, e.g. the seat minimum. */
  note?: string;
  /** Call to action under the column; the page owns plan state, not this table. */
  footer?: ReactNode;
}

interface Props {
  /** The `GET /api/pricing` plans. Every cell is derived from these. */
  plans: readonly PricingContractPlan[];
  columns: readonly PlanComparisonColumn[];
  /** Contract credit costs, so image, video and chat rows read as example equivalents. */
  creditExamples?: PricingCreditExamples;
  /** Optional line under the table (e.g. the Managed AgentHost add-on). */
  footnote?: ReactNode;
}

type Translate = ReturnType<typeof useTranslations>;

function withSeat(t: Translate, value: string, perSeat: boolean): string {
  return perSeat ? t('limitFormat.perSeat', { value }) : value;
}

/** The text of one cell: a catalog format fed by the contract value. */
function cellText(cell: ComparisonCell, t: Translate, fmt: Formatter): string {
  switch (cell.type) {
    case 'unlimited': return t('limitFormat.unlimited');
    case 'autoOnly': return t('limitFormat.autoOnly');
    case 'notIncluded': return t('limitFormat.notIncluded');
    case 'drawsCredits': return t('limitFormat.drawsCredits');
    case 'packOnly': return t('limitFormat.packOnly');
    case 'bytes': {
      // The shared byte rule: whole bytes, one decimal from KB up.
      const digits = cell.unit === 'byte' ? 0 : 1;
      return withSeat(t, fmt.number(cell.count, { style: 'unit', unit: cell.unit, minimumFractionDigits: digits, maximumFractionDigits: digits }), cell.perSeat);
    }
    case 'equivalent':
      return withSeat(t, t(`limitFormat.equiv.${cell.kind}`, { count: cell.count }), cell.perSeat);
    case 'days': return t('limitFormat.days', { count: cell.count });
    case 'credits': return withSeat(t, t('limitFormat.credits', { count: fmt.number(cell.count) }), cell.perSeat);
    case 'minutes': return withSeat(t, t('limitFormat.minutes', { count: fmt.number(cell.count) }), cell.perSeat);
    case 'perFiveHours': return t('limitFormat.perFiveHours', { count: fmt.number(cell.count) });
    case 'count': return withSeat(t, fmt.number(cell.count), cell.perSeat);
    default: return '';
  }
}

function Cell({ cell }: { cell: ComparisonCell | undefined }) {
  const t = useTranslations('pricing');
  const tc = useTranslations('common');
  const fmt = useFormat();
  if (!cell || cell.type === 'missing') return <span className={styles.muted}>—</span>;
  if (cell.type === 'yes' || cell.type === 'no') {
    const included = cell.type === 'yes';
    // The glyph is decorative; the label keeps the yes/no a screen reader needs.
    return (
      <Icon
        name={included ? 'check' : 'minus'}
        size={16}
        className={included ? styles.check : styles.dash}
        role="img"
        aria-hidden={false}
        aria-label={included ? tc('yes') : tc('no')}
      />
    );
  }
  return <>{cellText(cell, t, fmt)}</>;
}

/** The limits a plan card calls out; the full set lives in the comparison table. */
const HIGHLIGHT_ROWS: readonly string[] = [
  'aiCreditsMonthlyPerSeat',
  'containerMinutesMonthlyPerSeat',
  'dataStorageBytesPerSeat',
  'historyRetentionDays',
];

/**
 * A plan card's feature list, from the same contract and the same labels and
 * formats as the table. Replaces the hand-written per-plan feature strings.
 */
export function PlanLimitHighlights({ plan, className, itemClassName }: { plan: PricingContractPlan; className?: string; itemClassName?: string }) {
  const t = useTranslations('pricing');
  const fmt = useFormat();
  const rows = buildComparisonRows([plan]).filter((row) => HIGHLIGHT_ROWS.includes(row.id));
  return (
    <ul className={className}>
      {rows.map((row) => {
        const cell = row.cells[plan.tier];
        return cell && cell.type !== 'missing'
          ? <li key={row.id} className={itemClassName}>{t('limitHighlight', { label: t(row.labelKey), value: cellText(cell, t, fmt) })}</li>
          : null;
      })}
    </ul>
  );
}

/**
 * Plan comparison, rendered entirely from the pricing contract: rows come from
 * the limits each plan carries, labels and formats from the catalogs.
 */
export function PlanComparisonTable({ plans, columns, creditExamples, footnote }: Props) {
  const t = useTranslations('pricing');
  const rows = buildComparisonRows(plans, creditExamples);
  const hasFooter = columns.some((column) => column.footer != null);

  return (
    <section className={styles.card} aria-labelledby="plan-comparison-title">
      <div className={styles.title} id="plan-comparison-title">{t('planComparison')}</div>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('colFeature')}</th>
              {columns.map((column) => (
                <th scope="col" key={column.tier}>
                  {column.name}
                  <span className={styles.headPrice}>{column.priceLabel}</span>
                  {column.note && <span className={styles.headNote}>{column.note}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className={styles.rowLabel}>{t(row.labelKey)}</th>
                {columns.map((column) => (
                  <td key={column.tier}><Cell cell={row.cells[column.tier]} /></td>
                ))}
              </tr>
            ))}
          </tbody>
          {hasFooter && (
            <tfoot>
              <tr>
                <td />
                {columns.map((column) => <td key={column.tier}>{column.footer}</td>)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {footnote && <p className={styles.footnote}>{footnote}</p>}
    </section>
  );
}

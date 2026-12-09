/**
 * Which period the `billing-reconcile` operation reconciles. The OpenRouter export serves only COMPLETED
 * UTC days, so the period ends at the start of today: the month so far, completed days only. On the 1st
 * that is empty, so the PREVIOUS full month is reconciled instead.
 */
import { utcDayStart, utcMonthStart } from '../../llm/tokenUsage';
import { describeReconciliation, type ReconcileReport } from './reconcileApiBilling';
import { isWithinActivityWindow } from './openRouterSpend';

export function reconcilePeriod(now: Date): { from: Date; to: Date } {
  const monthStart = utcMonthStart(now);
  const today = utcDayStart(now);
  if (today.getTime() > monthStart.getTime()) return { from: monthStart, to: today };
  const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return { from: utcMonthStart(previousMonth), to: monthStart };
}

/** The operation's summary: the report line, plus why the OpenRouter export was not read when the period is past its 30-day window. */
export function describeReconcileRun(report: ReconcileReport, period: { from: Date; to: Date }, now: Date): string {
  const summary = describeReconciliation(report);
  const outsideWindow = !isWithinActivityWindow(period, now);
  const openRouterUnavailable = report.vendorExports.some((line) => line.source === 'openrouter' && line.status === 'unavailable');
  return outsideWindow && openRouterUnavailable ? `${summary}; openrouter: vendor export outside the 30-day window` : summary;
}

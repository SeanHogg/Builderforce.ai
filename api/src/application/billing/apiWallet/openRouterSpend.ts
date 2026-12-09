/**
 * THE VENDOR EXPORT for reconciliation: what OpenRouter says it billed us over a period, from its
 * activity API. Contract (https://openrouter.ai/docs/api/api-reference/analytics/get-user-activity):
 * `GET https://openrouter.ai/api/v1/activity`, `Authorization: Bearer <management key>`, optional
 * `date=YYYY-MM-DD` (a single UTC day in the last 30 completed days); with no `date` it returns every
 * one of those days as `{ data: [{ date, usage, byok_usage_inference, requests, ... }] }` where `usage`
 * is the cost in USD paid from OpenRouter credits (`byok_usage_inference` is paid to the upstream
 * provider, not to OpenRouter, so it is not part of what OpenRouter billed us). One request, rows
 * filtered to `[from, to)` by their `date`. Needs a MANAGEMENT key (`OPENROUTER_MANAGEMENT_KEY`) — a
 * completion key gets 403. Without one, or when the vendor cannot be read, the answer is null and
 * reconciliation reports "vendor export unavailable" (a failed read is reported, never turned into a
 * zero that would look like drift).
 */
import { usdToMillicents } from '@builderforce/spend-contract';
import type { Env } from '../../../env';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { DAY_MS } from '../../../domain/shared/time';
import { utcDayStart } from '../../llm/tokenUsage';

const SOURCE = 'application/billing/apiWallet/openRouterSpend.ts';
export const OPENROUTER_ACTIVITY_URL = 'https://openrouter.ai/api/v1/activity';

interface ActivityRow { date?: string; usage?: number }

const WINDOW_DAYS = 30;

/** The readable window: the last 30 COMPLETED UTC days, `[start of today - 30d, start of today)`. */
export function openRouterActivityWindow(now: Date): { from: Date; to: Date } {
  const today = utcDayStart(now);
  return { from: new Date(today.getTime() - WINDOW_DAYS * DAY_MS), to: today };
}

/** True when `[from, to)` lies entirely inside the readable window (else spend would be under-reported). */
export function isWithinActivityWindow(period: { from: Date; to: Date }, now: Date): boolean {
  const w = openRouterActivityWindow(now);
  return period.from.getTime() >= w.from.getTime() && period.to.getTime() <= w.to.getTime();
}

/** Total spend in millicents for `[from, to)`, or null when no export can be read. */
export async function fetchOpenRouterSpendMillicents(
  env: Env, period: { from: Date; to: Date }, now: Date = new Date(),
): Promise<number | null> {
  const key = env.OPENROUTER_MANAGEMENT_KEY?.trim();
  if (!key) return null;
  const fromDay = period.from.toISOString().slice(0, 10);
  const toDay = period.to.toISOString().slice(0, 10);
  try {
    if (!isWithinActivityWindow(period, now)) {
      throw new Error(`OpenRouter activity: ${fromDay}..${toDay} is outside the last ${WINDOW_DAYS} completed UTC days the API serves`);
    }
    const res = await fetch(OPENROUTER_ACTIVITY_URL, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(`OpenRouter activity: ${res.status}`);
    const body = await res.json() as { data?: ActivityRow[] };
    if (!Array.isArray(body.data)) throw new Error('OpenRouter activity: response has no data array');
    let usd = 0;
    for (const row of body.data) {
      const day = String(row.date ?? '').slice(0, 10);
      if (day >= fromDay && day < toDay) usd += Number(row.usage) || 0;
    }
    return usdToMillicents(usd);
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'fetchOpenRouterSpendMillicents', level: 'warning' });
    return null;
  }
}

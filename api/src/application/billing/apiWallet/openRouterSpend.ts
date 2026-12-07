/**
 * THE VENDOR EXPORT for reconciliation: what OpenRouter says it billed us over a period, from its
 * activity API (one request per UTC day, summing each row's `usage` in USD). Needs a MANAGEMENT key
 * (`OPENROUTER_MANAGEMENT_KEY`) — the completion key cannot read activity. Without one, or when the
 * vendor cannot be read, the answer is null and reconciliation reports "vendor export unavailable"
 * (a failed read is reported, never turned into a zero that would look like drift).
 */
import { MILLICENTS_PER_USD } from '@builderforce/spend-contract';
import type { Env } from '../../../env';
import { reportCaughtError } from '../../observability/caughtErrorReporter';

const SOURCE = 'application/billing/apiWallet/openRouterSpend.ts';
const ACTIVITY_URL = 'https://openrouter.ai/api/v1/activity';
const MAX_DAYS = 32;
const DAY_MS = 86_400_000;

/** Total spend in millicents for `[from, to)`, or null when no export can be read. */
export async function fetchOpenRouterSpendMillicents(env: Env, period: { from: Date; to: Date }): Promise<number | null> {
  const key = env.OPENROUTER_MANAGEMENT_KEY?.trim();
  if (!key) return null;
  const days: string[] = [];
  for (let at = period.from.getTime(); at < period.to.getTime() && days.length < MAX_DAYS; at += DAY_MS) {
    days.push(new Date(at).toISOString().slice(0, 10));
  }
  try {
    let usd = 0;
    for (const day of days) {
      const res = await fetch(`${ACTIVITY_URL}?date=${day}`, { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) throw new Error(`OpenRouter activity ${day}: ${res.status}`);
      const body = await res.json() as { data?: Array<{ usage?: number }> };
      usd += (body.data ?? []).reduce((sum, row) => sum + (Number(row.usage) || 0), 0);
    }
    return Math.round(usd * MILLICENTS_PER_USD);
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'fetchOpenRouterSpendMillicents', level: 'warning' });
    return null;
  }
}

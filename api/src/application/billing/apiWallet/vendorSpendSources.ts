/**
 * THE RECONCILE-SOURCE SEAM — every vendor export `billing-reconcile` compares the ledger with
 * (zero-cost-platform §8.5 part 5). One entry per vendor: which admin-key env var unlocks its export,
 * which recorded rows it is compared against, and how its spend for a period is read.
 *
 * A source whose key is unset is SKIPPED (the summary names the missing variable); a source whose
 * export cannot be read is UNAVAILABLE (reported, never turned into a zero that would look like drift).
 * Adding a vendor is one entry here, nothing else.
 */
import { MILLICENTS_PER_CENT, MILLICENTS_PER_USD } from '@builderforce/spend-contract';
import type { Env } from '../../../env';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { fetchOpenRouterSpendMillicents } from './openRouterSpend';

const SOURCE = 'application/billing/apiWallet/vendorSpendSources.ts';
/** Pages one export read follows at most; a bigger answer is a read failure, not a silent cut. */
const MAX_PAGES = 50;

export type ReconcilePeriod = { from: Date; to: Date };

export interface VendorSpendSource {
  /** The vendor's name in the summary. */
  id: string;
  /** The admin key that unlocks the export; unset = skipped. */
  keyEnv: 'OPENROUTER_MANAGEMENT_KEY' | 'ANTHROPIC_ADMIN_KEY' | 'OPENAI_ADMIN_KEY';
  /** The model-id providers whose recorded cost this export is compared with; null = every row. */
  providers: readonly string[] | null;
  /** The vendor's spend in millicents for the period. Throws (or answers null, having reported why) when the export cannot be read. */
  fetchSpendMillicents(key: string, period: ReconcilePeriod, env: Env): Promise<number | null>;
}

async function getJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${new URL(url).host} ${new URL(url).pathname}: ${res.status}`);
  return await res.json() as T;
}

/** Follow a `has_more` / `next_page` cursor, summing each page. */
async function sumPages(
  pageUrl: (cursor: string | null) => string,
  headers: Record<string, string>,
  sumOf: (body: never) => number,
): Promise<number> {
  let total = 0;
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body: { has_more?: boolean; next_page?: string | null } = await getJson<{ has_more?: boolean; next_page?: string | null }>(pageUrl(cursor), headers);
    total += sumOf(body as never);
    if (!body.has_more || !body.next_page) return total;
    cursor = body.next_page;
  }
  throw new Error(`export exceeded ${MAX_PAGES} pages`);
}

/** Anthropic Usage and Cost Analytics API (`/v1/organizations/analytics/cost`): `amount` is a decimal string in CENTS. */
const anthropicSource: VendorSpendSource = {
  id: 'anthropic', keyEnv: 'ANTHROPIC_ADMIN_KEY', providers: ['anthropic'],
  fetchSpendMillicents: async (key, period) => {
    const base = new URL('https://api.anthropic.com/v1/organizations/analytics/cost');
    base.searchParams.set('starting_at', period.from.toISOString());
    base.searchParams.set('ending_at', period.to.toISOString());
    base.searchParams.set('limit', '1000');
    const cents = await sumPages(
      (cursor) => { const url = new URL(base); if (cursor) url.searchParams.set('page', cursor); return url.toString(); },
      { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'analytics-usage-cost-2026-08-24' },
      (body: { data?: Array<{ amount?: string | number }> }) => (body.data ?? []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    );
    return Math.round(cents * MILLICENTS_PER_CENT);
  },
};

/** OpenAI organization Costs API (`/v1/organization/costs`): daily buckets of `amount.value` in USD. */
const openAiSource: VendorSpendSource = {
  id: 'openai', keyEnv: 'OPENAI_ADMIN_KEY', providers: ['openai'],
  fetchSpendMillicents: async (key, period) => {
    const base = new URL('https://api.openai.com/v1/organization/costs');
    base.searchParams.set('start_time', String(Math.floor(period.from.getTime() / 1000)));
    base.searchParams.set('end_time', String(Math.ceil(period.to.getTime() / 1000)));
    base.searchParams.set('bucket_width', '1d');
    base.searchParams.set('limit', '31');
    const usd = await sumPages(
      (cursor) => { const url = new URL(base); if (cursor) url.searchParams.set('page', cursor); return url.toString(); },
      { Authorization: `Bearer ${key}` },
      (body: { data?: Array<{ results?: Array<{ amount?: { value?: number } }> }> }) => (body.data ?? [])
        .flatMap((bucket) => bucket.results ?? [])
        .reduce((sum, result) => sum + (Number(result.amount?.value) || 0), 0),
    );
    return Math.round(usd * MILLICENTS_PER_USD);
  },
};

/** OpenRouter's activity export: it serves every provider prefix, so it is compared with every row. */
const openRouterSource: VendorSpendSource = {
  id: 'openrouter', keyEnv: 'OPENROUTER_MANAGEMENT_KEY', providers: null,
  // It reads its own key and reports its own failures (null).
  fetchSpendMillicents: (_key, period, env) => fetchOpenRouterSpendMillicents(env, period),
};

export const VENDOR_SPEND_SOURCES: readonly VendorSpendSource[] = [openRouterSource, anthropicSource, openAiSource];

/** What one source said for the period. */
export type VendorSpendRead =
  | { source: string; status: 'skipped'; keyEnv: string }
  | { source: string; status: 'unavailable' }
  | { source: string; status: 'read'; vendorMillicents: number; providers: readonly string[] | null };

/** Read every source for the period: unset keys are skipped, failed reads reported and marked unavailable. */
export async function readVendorSpend(
  env: Env,
  period: ReconcilePeriod,
  sources: readonly VendorSpendSource[] = VENDOR_SPEND_SOURCES,
): Promise<VendorSpendRead[]> {
  return Promise.all(sources.map(async (source): Promise<VendorSpendRead> => {
    const key = env[source.keyEnv]?.trim();
    if (!key) return { source: source.id, status: 'skipped', keyEnv: source.keyEnv };
    try {
      const vendorMillicents = await source.fetchSpendMillicents(key, period, env);
      if (vendorMillicents === null) return { source: source.id, status: 'unavailable' };
      return { source: source.id, status: 'read', vendorMillicents, providers: source.providers };
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'readVendorSpend', context: { vendor: source.id }, level: 'warning' });
      return { source: source.id, status: 'unavailable' };
    }
  }));
}

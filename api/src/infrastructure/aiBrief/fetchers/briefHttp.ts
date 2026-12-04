/**
 * The HTTP seam every Daily AI Brief fetcher reads through: the shared User-Agent (a generic bot name,
 * no personal data), the per-source abort signal and one rule for a failed read - it THROWS with the
 * status, and the collector reports it against the source key.
 */
import type { FetchContext } from '../../../application/aiBrief/briefPorts';

export const BRIEF_USER_AGENT = 'BuilderforceBriefBot/1.0';

async function read(ctx: FetchContext, url: string, headers: Record<string, string>): Promise<Response> {
  const res = await ctx.fetchFn(url, { headers: { 'User-Agent': BRIEF_USER_AGENT, ...headers }, signal: ctx.signal });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res;
}

export async function fetchBriefText(
  ctx: FetchContext,
  url: string,
  accept = 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
): Promise<string> {
  return (await read(ctx, url, { Accept: accept })).text();
}

export async function fetchBriefJson<T>(ctx: FetchContext, url: string, headers: Record<string, string> = {}): Promise<T> {
  return (await read(ctx, url, { Accept: 'application/json', ...headers })).json() as Promise<T>;
}

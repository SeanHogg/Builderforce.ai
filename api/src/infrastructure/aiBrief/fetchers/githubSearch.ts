/**
 * `github-search` fetcher: repositories created in the last two days under the row's `topics`, by stars.
 * The registry row holds the endpoint and the topics; the query is built here, so the row stays data.
 * Unauthenticated (shared `publicGithubHeaders`): a rate-limit refusal throws and is reported per source.
 */
import type { RawCandidate, SourceFetcher } from '../../../application/aiBrief/briefPorts';
import { publicGithubHeaders } from '../../github/publicGithubHeaders';
import { BRIEF_USER_AGENT, fetchBriefJson } from './briefHttp';
import { clipSummary, isoOrNull, oneLine } from './briefText';

export const GITHUB_WINDOW_DAYS = 2;
const PER_PAGE = 20;

interface GithubRepo {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  created_at?: string;
  stargazers_count?: number;
  language?: string | null;
  license?: { spdx_id?: string | null } | null;
}

export function githubSearchUrl(base: string, topics: readonly string[], now: Date): string {
  const since = new Date(now.getTime() - GITHUB_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const q = `${topics.map((topic) => `topic:${topic}`).join(' OR ')} created:>${since}`;
  const params = new URLSearchParams({ q, sort: 'stars', order: 'desc', per_page: String(PER_PAGE) });
  return `${base}?${params.toString()}`;
}

export const fetchGithubSearch: SourceFetcher = async (source, ctx) => {
  const topics = source.topics ?? [];
  if (topics.length === 0) throw new Error(`source ${source.key} has no topics`);
  const body = await fetchBriefJson<{ items?: GithubRepo[] }>(
    ctx,
    githubSearchUrl(source.url, topics, ctx.now),
    publicGithubHeaders(BRIEF_USER_AGENT),
  );
  return (body.items ?? []).flatMap((repo): RawCandidate[] => {
    if (!repo.html_url || !repo.full_name) return [];
    const facts = [
      `${repo.stargazers_count ?? 0} stars`,
      repo.language ?? null,
      repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? `licence ${repo.license.spdx_id}` : null,
    ].filter(Boolean).join(', ');
    return [{
      url: repo.html_url,
      title: repo.full_name,
      publishedAt: isoOrNull(repo.created_at),
      summary: clipSummary(`${oneLine(repo.description)} (${facts})`),
    }];
  });
};

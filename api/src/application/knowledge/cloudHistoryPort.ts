/**
 * cloudHistoryPort — the dossier's git history for a project's LINKED repository (docs/specs/
 * code-dossier.md §5): the newest commits as `HistoryCommit[]`, each with the files it touched.
 *
 * A provider's commit LIST carries no files; the files come one request per commit
 * (`RepoSource.listCommitFiles`). A commit's file list never changes, so each is cached under
 *   repo-commit-files:v1:{provider}/{host}/{owner}/{repo}/{sha}
 * through the canonical read-through cache for as long as the cache holds it, and only commits
 * never seen before reach the provider — in a bounded pool, so a cold read cannot flood the
 * Worker's subrequest budget.
 *
 * A failure is REPORTED and yields no history (`undefined`): the dossier then answers who/when
 * history questions with a `no-history` gap rather than a partial, misleading ownership table.
 * Files already fetched stay cached, so the retry costs only what failed.
 */
import { HISTORY_DAYS, HISTORY_MAX_COMMITS, type HistoryCommit } from '@builderforce/agent-tools';
import { getOrSetCached, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { RepoCommit, RepoCommitFile, RepoSource } from '../repos/sources/RepoSource';
import { mapWithConcurrency } from '../runtime/boundedPool';

const SOURCE = 'application/knowledge/cloudHistoryPort.ts';

/** A provider's commit list is one page of at most this many commits. */
export const CLOUD_HISTORY_PAGE = 100;
/** Commits whose files are fetched at once. */
export const CLOUD_HISTORY_CONCURRENCY = 6;
/** A commit's file list is immutable; keep it for a year. */
export const COMMIT_FILES_TTL_SECONDS = 365 * 86_400;
const DAY_MS = 86_400_000;

/** The repository the history is read from. */
export interface CloudHistoryRepo {
  provider: string;
  host: string | null;
  owner: string;
  repo: string;
  ref: string;
}

export interface CloudHistoryDeps {
  cacheEnv: CacheEnv;
  source: RepoSource;
  repo: CloudHistoryRepo;
  now?: () => number;
  limit?: number;
}

export function commitFilesCacheKey(repo: Pick<CloudHistoryRepo, 'provider' | 'host' | 'owner' | 'repo'>, sha: string): string {
  return `repo-commit-files:v1:${repo.provider}/${repo.host ?? '-'}/${repo.owner}/${repo.repo}/${sha}`;
}

/** First line of a commit message. */
const subjectOf = (message: string): string => message.split(/\r?\n/, 1)[0]?.trim() ?? '';

/** One commit's `HistoryCommit`, from its list entry and its files. */
export function toHistoryCommit(commit: RepoCommit, files: readonly RepoCommitFile[]): HistoryCommit {
  const paths = [...new Set(files.map((f) => f.path))];
  const added = [...new Set(files.filter((f) => f.status === 'added').map((f) => f.path))];
  const footer = commit.message.trimEnd().split(/\r?\n\s*\r?\n/).slice(1).pop() ?? '';
  const agentIds = [...new Set(footer.split(/\r?\n/).flatMap(line => {
    const id = /^(?:Agent-Id|BuilderForce-Agent):\s*(.+)$/i.exec(line)?.[1]?.trim();
    return id ? [id] : [];
  }))];
  return {
    ...(agentIds.length ? { agentIds } : {}),
    at: commit.date,
    paths,
    fileCount: files.length,
    sha: commit.sha,
    subject: subjectOf(commit.message),
    ...(commit.author ? { author: { name: commit.author.name, email: commit.author.email } } : {}),
    added,
  };
}

/** The history of `deps.repo.ref`, newest first within the history window; `undefined` on any failure. */
export async function loadCloudHistory(deps: CloudHistoryDeps): Promise<HistoryCommit[] | undefined> {
  const { source, repo } = deps;
  const since = (deps.now ?? Date.now)() - HISTORY_DAYS * DAY_MS;
  let listed: RepoCommit[];
  try {
    listed = await source.listCommits(repo.ref, Math.min(deps.limit ?? CLOUD_HISTORY_PAGE, HISTORY_MAX_COMMITS, CLOUD_HISTORY_PAGE));
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'listCommits', context: { repo: `${repo.owner}/${repo.repo}`, ref: repo.ref } });
    return undefined;
  }
  const inWindow = listed.filter((c) => c.sha && Number.isFinite(Date.parse(c.date)) && Date.parse(c.date) >= since);

  const files = await mapWithConcurrency(inWindow, CLOUD_HISTORY_CONCURRENCY, async (commit): Promise<RepoCommitFile[] | null> => {
    try {
      return await getOrSetCached<RepoCommitFile[]>(
        deps.cacheEnv,
        commitFilesCacheKey(repo, commit.sha),
        () => source.listCommitFiles(commit.sha),
        { kvTtlSeconds: COMMIT_FILES_TTL_SECONDS },
      );
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'listCommitFiles', context: { repo: `${repo.owner}/${repo.repo}`, sha: commit.sha } });
      return null;
    }
  });
  if (files.some((f) => f === null)) return undefined;
  return inWindow.map((commit, i) => toHistoryCommit(commit, files[i] as RepoCommitFile[]));
}

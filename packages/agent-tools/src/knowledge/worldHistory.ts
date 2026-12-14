import { srcRef } from '@seanhogg/builderforce-memory/knowledge';

export interface RecentCommit {
  sha: string;
  at: string;
  title: string;
  paths: string[];
  author?: string;
  parent?: string;
  agentIds?: string[];
}

/** Refs one commit lists at most (a mass rename must not flood the bridge). */
const MAX_REFS_PER_COMMIT = 200;

/** Commits as the view's history, with each path as a node ref. Pure. */
export function historyOf(commits: readonly RecentCommit[], rootId: string) {
  return commits.map((c) => ({
    sha: c.sha, at: c.at, title: c.title,
    ...(c.agentIds?.length ? { agentIds: c.agentIds } : {}),
    ...(c.author ? { author: c.author } : {}),
    // The first parent, only when it is a real sha (it reaches `git show <rev>:<path>`): a compare's Before reads the file there.
    ...(c.parent && /^[0-9a-f]{7,64}$/i.test(c.parent) ? { parent: c.parent.toLowerCase() } : {}),
    refs: c.paths.slice(0, MAX_REFS_PER_COMMIT).map((p) => srcRef(rootId, p)),
  }));
}

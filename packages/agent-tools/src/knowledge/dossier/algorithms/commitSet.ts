/** The two rules every history algorithm shares: which commits touch a scope, and who an author is. Pure. */

import type { HistoryCommit } from '../../historyPort.js';

/** The commits touching any of `paths`, newest first. */
export function touching(commits: readonly HistoryCommit[], paths: Iterable<string>): HistoryCommit[] {
    const wanted = new Set(paths);
    return commits.filter((c) => c.paths.some((p) => wanted.has(p))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** An author's identity: the lower-cased email, else the name. Undefined when the commit names none. */
export function authorIdOf(commit: HistoryCommit): string | undefined {
    return commit.author ? commit.author.email.trim().toLowerCase() || commit.author.name.trim() || undefined : undefined;
}

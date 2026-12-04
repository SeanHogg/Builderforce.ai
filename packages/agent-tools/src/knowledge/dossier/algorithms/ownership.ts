/** Ownership by commit share (Bird et al. 2011, "Don't Touch My Code!"). Pure. */

import type { HistoryCommit } from '../../historyPort.js';
import { authorIdOf, touching } from './commitSet.js';

/** At or above this commit share an author is a major contributor; below it, minor. */
export const MAJOR_SHARE = 0.05;

export interface AuthorShare { id: string; name: string; commits: number; share: number }

export function ownershipOf(commits: readonly HistoryCommit[], paths: Iterable<string>): { authors: AuthorShare[]; majors: number } {
    const byId = new Map<string, { name: string; commits: number }>();
    let total = 0;
    for (const c of touching(commits, paths)) {
        const id = authorIdOf(c);
        if (!id) continue;
        total++;
        // Newest first: the first name seen is the author's current one.
        const held = byId.get(id) ?? { name: c.author!.name || id, commits: 0 };
        held.commits++;
        byId.set(id, held);
    }
    const authors = [...byId]
        .map(([id, a]) => ({ id, name: a.name, commits: a.commits, share: a.commits / total }))
        .sort((a, b) => b.commits - a.commits || a.id.localeCompare(b.id));
    return { authors, majors: authors.filter((a) => a.share >= MAJOR_SHARE).length };
}

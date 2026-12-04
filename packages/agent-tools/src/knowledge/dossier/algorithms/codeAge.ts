/** When a scope was introduced and last changed, and how steady it has been (docs/specs/code-dossier.md §2). Pure. */

import type { HistoryCommit } from '../../historyPort.js';
import { touching } from './commitSet.js';

const DAY_MS = 86_400_000;
export const RECENT_DAYS = 90;
export const PRIOR_DAYS = 275;

export interface CodeAge {
    /** `bounded` 1: no commit that created a path was read, so this is only the oldest one seen. */
    introduced?: { at: string; sha?: string; bounded: 0 | 1 };
    last?: { at: string; name?: string; sha?: string };
    ageDays?: number;
    /** Commits in the last {@link RECENT_DAYS} days. */
    recent: number;
    /** Commits in the {@link PRIOR_DAYS} days before those. */
    prior: number;
    /** 0..100, 100 = steady: the earlier daily rate's share of both daily rates. */
    stability: number;
}

export function codeAge(commits: readonly HistoryCommit[], paths: Iterable<string>, now: number = Date.now()): CodeAge {
    const wanted = new Set(paths);
    const touched = touching(commits, wanted);
    const daysAgo = (c: HistoryCommit): number => (now - Date.parse(c.at)) / DAY_MS;
    const recent = touched.filter((c) => daysAgo(c) <= RECENT_DAYS).length;
    const prior = touched.filter((c) => daysAgo(c) > RECENT_DAYS && daysAgo(c) <= RECENT_DAYS + PRIOR_DAYS).length;
    const recentRate = recent / RECENT_DAYS;
    const priorRate = prior / PRIOR_DAYS;
    const stability = recentRate + priorRate === 0 ? 100 : Math.round((100 * priorRate) / (priorRate + recentRate));
    const last = touched[0];
    if (!last) return { recent, prior, stability };
    const created = [...touched].reverse().find((c) => c.added?.some((p) => wanted.has(p)));
    const first = created ?? touched[touched.length - 1]!;
    return {
        introduced: { at: first.at, ...(first.sha ? { sha: first.sha } : {}), bounded: created ? 0 : 1 },
        last: { at: last.at, ...(last.author?.name ? { name: last.author.name } : {}), ...(last.sha ? { sha: last.sha } : {}) },
        ageDays: Math.floor(daysAgo(first)),
        recent, prior, stability,
    };
}

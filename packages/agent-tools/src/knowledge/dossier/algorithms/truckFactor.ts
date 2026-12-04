/** Degree-of-Authorship (Fritz et al. 2014) and the greedy truck factor (Avelino et al. 2016). Pure. */

import type { HistoryCommit } from '../../historyPort.js';
import { authorIdOf, touching } from './commitSet.js';

const DOA_BASE = 3.293;
const DOA_FIRST_AUTHORSHIP = 1.098;
const DOA_DELIVERIES = 0.164;
const DOA_ACCEPTANCES = 0.321;
const MIN_NORMALISED_DOA = 0.75;
/** The truck factor is reached when MORE than this share of the files has no author left. */
const ORPHAN_LIMIT = 0.5;

/** `fa` 1 when the author created the file, `dl` their commits to it, `ac` other authors' commits to it. */
export function doa(fa: number, dl: number, ac: number): number {
    return DOA_BASE + DOA_FIRST_AUTHORSHIP * fa + DOA_DELIVERIES * dl - DOA_ACCEPTANCES * Math.log(1 + ac);
}

interface Touches { total: number; byAuthor: Map<string, { commits: number; created: boolean }> }

/** The authors of each file of `paths` that has an authored commit. */
export function fileAuthors(commits: readonly HistoryCommit[], paths: Iterable<string>): Map<string, Set<string>> {
    const wanted = new Set(paths);
    const files = new Map<string, Touches>();
    for (const c of touching(commits, wanted)) {
        const id = authorIdOf(c);
        if (!id) continue;
        for (const path of new Set(c.paths)) {
            if (!wanted.has(path)) continue;
            const file = files.get(path) ?? { total: 0, byAuthor: new Map<string, { commits: number; created: boolean }>() };
            const author = file.byAuthor.get(id) ?? { commits: 0, created: false };
            author.commits++;
            author.created ||= c.added?.includes(path) ?? false;
            file.total++;
            file.byAuthor.set(id, author);
            files.set(path, file);
        }
    }
    const out = new Map<string, Set<string>>();
    for (const [path, file] of files) {
        const scores = [...file.byAuthor].map(([id, a]) => [id, doa(a.created ? 1 : 0, a.commits, file.total - a.commits)] as const);
        const max = Math.max(...scores.map(([, s]) => s));
        out.set(path, new Set(scores.filter(([, s]) => s >= DOA_BASE && s / max >= MIN_NORMALISED_DOA).map(([id]) => id)));
    }
    return out;
}

/** How many people must leave before most of the files have no author, and who they are. */
export function truckFactor(commits: readonly HistoryCommit[], paths: Iterable<string>): { count: number; people: string[] } {
    const wanted = [...paths];
    const files = [...fileAuthors(commits, wanted).values()].map((authors) => new Set(authors));
    const names = new Map<string, string>();
    for (const c of touching(commits, wanted)) {
        const id = authorIdOf(c);
        if (id && !names.has(id)) names.set(id, c.author!.name || id);
    }
    const removed: string[] = [];
    const orphaned = (): number => files.filter((f) => f.size === 0).length;
    while (files.length > 0 && orphaned() / files.length <= ORPHAN_LIMIT) {
        const covered = new Map<string, number>();
        for (const f of files) for (const id of f) covered.set(id, (covered.get(id) ?? 0) + 1);
        const top = [...covered].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
        if (!top) break;
        removed.push(top[0]);
        for (const f of files) f.delete(top[0]);
    }
    return { count: removed.length, people: removed.map((id) => names.get(id) ?? id) };
}

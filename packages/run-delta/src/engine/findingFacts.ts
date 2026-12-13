/**
 * engine/findingFacts.ts — the ONE definition of the finding predicates the engine, the verdicts, the
 * headline and the blocking policy share.
 */

import { pathOfRef } from '@seanhogg/builderforce-memory/knowledge';
import type { DeltaFinding } from '../contract.js';
import { DUPLICATE_KIND } from '../registry/analyzers.js';
import { sortedUnique } from './text.js';

/** The root-relative file a finding member names: a `src:` node ref's path, or a plain path with any `#symbol` cut. */
export const memberPath = (member: string): string => pathOfRef(member) ?? member.split('#')[0]!;

/**
 * Whether a `changed` duplicate group GREW: after has more copies than before. A group that shrank, or whose copy was edited in
 * place (exact becoming near), did not. Reads the two sides' evidence rows (one per copy), so it holds whatever lineage
 * sub-kind memory found.
 */
export function grewOf(f: DeltaFinding): boolean {
    if (f.lineage !== 'changed') return false;
    if (f.change === 'grew') return true;
    const copies = (side: 'before' | 'after'): number => f.evidence.filter((e) => e.side === side).length;
    const before = copies('before');
    return before > 0 && copies('after') > before;
}

/**
 * Introduced or changed by this run, not waived: what verdicts and blocking count. `present` never counts. A duplicate group read
 * `changed` that did NOT grow (a copy was deleted, or edited in place) added no duplication, so it is never fresh: a consolidation
 * that removes a copy must not read as worse.
 */
export const isFresh = (f: DeltaFinding): boolean => {
    if (f.waiver) return false;
    if (f.lineage === 'introduced') return true;
    return f.lineage === 'changed' && (f.ruleId !== DUPLICATE_KIND || grewOf(f));
};

/** A finding that takes part in a verdict at all (not `present`, not waived). */
export const isOpen = (f: DeltaFinding): boolean => !f.waiver && f.lineage !== 'present';

/** A caller's path as the delta names it: POSIX separators, no leading `./`. */
export const sessionPath = (path: string): string => path.replace(/\\/g, '/').replace(/^(\.\/)+/, '');

/** Every root-relative file a finding names, from its evidence and identity members; sorted, deduped. */
export function filesOf(f: DeltaFinding): string[] {
    const paths = new Set<string>();
    for (const e of f.evidence) paths.add(e.path);
    for (const m of f.identity.members) paths.add(memberPath(m));
    return sortedUnique(paths);
}

/**
 * engine/duplication.ts — THE ONE before/after counter for duplicate implementations, copy-paste clones and unused code
 * (AE-G090). A run's final answer quotes this measurement instead of the model's claim. Pure: it only reads a delta.
 *
 * Before = findings that existed before the run (resolved, persisting, changed); after = those that exist after it
 * (introduced, persisting, changed, present). Scope = the findings touching the session's paths.
 */

import { JS_LANGUAGE, type DuplicateMatch } from '@builderforce/code/duplicates';
import type { DeltaFinding, RunDelta } from '../contract.js';
import { ANALYZER_TOOLS, DUPLICATE_KIND } from '../registry/analyzers.js';
import { filesOf, grewOf, sessionPath } from './findingFacts.js';

export interface DuplicationSide {
    groups: number;
    members: number;
    byMatch: Record<DuplicateMatch, number>;
    cloneGroups: number;
    unusedExports: number;
    unusedFiles: number;
}

export interface DuplicationSurvivor {
    match: string;
    name?: string;
    /** `path:line` (or the bare path when the line is unknown). */
    members: string[];
    /** How this run left the group: made by it, changed by it, or already there (`present` reads as persisting). */
    lineage: 'introduced' | 'changed' | 'persisting';
    /** A `changed` group that gained a copy. */
    grew?: true;
}

export interface DuplicationCounts {
    /** The duplicates analyzer measured this run (a `measuredBy` row with status ok). */
    measured: boolean;
    before: DuplicationSide;
    after: DuplicationSide;
    scopeBefore: DuplicationSide;
    scopeAfter: DuplicationSide;
    /** After-side duplicate groups touching the scope. */
    survivors: DuplicationSurvivor[];
    /** The languages the duplicates analyzer measured (its `measuredBy` row); absent when the host's analyzer did not say. */
    languages?: string[];
}

/** The tool whose measurement `measured` reports; spelled as the registry row's tool name. */
const DUPLICATES_TOOL = ANALYZER_TOOLS.duplicates;
const BEFORE_LINEAGES: ReadonlySet<string> = new Set(['resolved', 'persisting', 'changed']);
const AFTER_LINEAGES: ReadonlySet<string> = new Set(['introduced', 'persisting', 'changed', 'present']);

const emptySide = (): DuplicationSide => ({
    groups: 0, members: 0, byMatch: { exact: 0, near: 0, 'same-name': 0 }, cloneGroups: 0, unusedExports: 0, unusedFiles: 0,
});

const paramNumber = (f: DeltaFinding, key: string): number | undefined => {
    const v = f.params[key];
    return typeof v === 'number' ? v : undefined;
};

function addTo(side: DuplicationSide, f: DeltaFinding): void {
    switch (f.ruleId) {
        case DUPLICATE_KIND: {
            side.groups += 1;
            side.members += paramNumber(f, 'members') ?? f.identity.members.length;
            const match = f.params.match;
            if (match === 'exact' || match === 'near' || match === 'same-name') side.byMatch[match] += 1;
            break;
        }
        case 'clone-group': side.cloneGroups += 1; break;
        case 'unused-export': side.unusedExports += 1; break;
        case 'unused-file': side.unusedFiles += 1; break;
        default: break;
    }
}

/** `path:line` for each member, from the after-side evidence (or the identity members when there is none). */
function memberRefs(f: DeltaFinding): string[] {
    const at = f.evidence.filter((e) => e.side === 'after');
    if (at.length === 0) return filesOf(f);
    return [...new Set(at.map((e) => (e.line !== undefined ? `${e.path}:${e.line}` : e.path)))].sort();
}

/** What a duplicate group is called by a consolidation task: its symbol name, or one of its member paths. */
const namedBy = (f: DeltaFinding, named: ReadonlySet<string>): boolean =>
    named.size > 0 && ((typeof f.params.name === 'string' && named.has(f.params.name)) || filesOf(f).some((p) => named.has(p)));

/**
 * The survivors that fail a gate: on a consolidation run every surviving copy; on any other run only the groups this run
 * introduced or grew (an old duplicate it merely touched is not its to fix).
 */
export function failingSurvivors(counts: DuplicationCounts, consolidation: boolean): DuplicationSurvivor[] {
    return consolidation ? [...counts.survivors] : counts.survivors.filter((s) => s.lineage === 'introduced' || s.grew === true);
}

/**
 * `paths` scopes the touched-file counts. `named`: what a consolidation task names; an after-side duplicate group named that way
 * is a survivor even when it lies outside the touched files. Named tokens are read as session paths (`.\a\b.ts` is `a/b.ts`).
 */
export function duplicationCounts(delta: RunDelta, paths?: readonly string[], named?: readonly string[]): DuplicationCounts {
    const wanted = paths ? new Set(paths.map(sessionPath)) : undefined;
    const nameSet = new Set((named ?? []).map(sessionPath));
    const touching = (f: DeltaFinding): boolean => !wanted || filesOf(f).some((p) => wanted.has(p));
    const out: DuplicationCounts = {
        measured: false, before: emptySide(), after: emptySide(), scopeBefore: emptySide(), scopeAfter: emptySide(), survivors: [],
    };
    const run = delta.dimensions.flatMap((d) => d.measuredBy).find((m) => m.tool === DUPLICATES_TOOL && m.status === 'ok');
    out.measured = run !== undefined;
    if (run?.languages) out.languages = [...run.languages];
    for (const f of delta.dimensions.flatMap((d) => d.findings)) {
        const inScope = touching(f);
        if (BEFORE_LINEAGES.has(f.lineage)) {
            addTo(out.before, f);
            if (inScope) addTo(out.scopeBefore, f);
        }
        if (AFTER_LINEAGES.has(f.lineage)) {
            addTo(out.after, f);
            if (inScope) addTo(out.scopeAfter, f);
            if (f.ruleId === DUPLICATE_KIND && (inScope || namedBy(f, nameSet))) {
                const name = f.params.name;
                out.survivors.push({
                    match: String(f.params.match ?? 'unknown'), ...(name !== undefined ? { name: String(name) } : {}), members: memberRefs(f),
                    lineage: f.lineage === 'introduced' || f.lineage === 'changed' ? f.lineage : 'persisting',
                    ...(grewOf(f) ? { grew: true as const } : {}),
                });
            }
        }
    }
    return out;
}

/** Whether the counts say anything: the duplicates tool measured, or some counter is above zero. */
export function hasDuplicationData(c: DuplicationCounts): boolean {
    const used = (x: DuplicationSide): boolean => x.groups + x.cloneGroups + x.unusedExports + x.unusedFiles > 0;
    return c.measured || used(c.before) || used(c.after);
}

const arrow = (before: number, after: number): string => `${before} → ${after}`;

/** MODEL-facing plain English: the measured line a final answer must quote. The first pair covers the directories that were measured, not the whole repository. */
export function duplicationSummaryLine(c: DuplicationCounts): string {
    if (!c.measured) return 'Duplicate implementations: not measured (duplicates analyzer did not run).';
    return `Duplicate implementations in measured packages: ${arrow(c.before.groups, c.after.groups)} (touched files ${arrow(c.scopeBefore.groups, c.scopeAfter.groups)}); `
        + `copy-paste clones ${arrow(c.before.cloneGroups, c.after.cloneGroups)}; `
        + `unused exports ${arrow(c.before.unusedExports, c.after.unusedExports)}; `
        + `unused files ${arrow(c.before.unusedFiles, c.after.unusedFiles)}.` + languagesNote(c.languages);
}

/** The languages a measurement covered, never silent: JS/TS alone says that no tree-sitter port was bound. Empty without a list. */
function languagesNote(languages: readonly string[] | undefined): string {
    if (!languages) return '';
    const names = languages.map((l) => (l === JS_LANGUAGE ? 'JS/TS' : l));
    return languages.length === 1 && languages[0] === JS_LANGUAGE
        ? ' Languages measured: JS/TS only (no tree-sitter port bound).'
        : ` Languages measured: ${names.join(', ')}.`;
}

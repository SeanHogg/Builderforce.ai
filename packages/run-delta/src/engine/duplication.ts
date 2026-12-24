/**
 * engine/duplication.ts — THE ONE before/after counter for duplicate implementations, copy-paste clones and unused code
 * (AE-G090). A run's final answer quotes this measurement instead of the model's claim. Pure: it only reads a delta.
 *
 * Before = findings that existed before the run (resolved, persisting, changed); after = those that exist after it
 * (introduced, persisting, changed, present). Scope = the findings touching the session's paths.
 */

import type { DuplicateMatch } from '@builderforce/code/duplicates';
import type { DeltaFinding, PartlyMeasuredFile, RunDelta } from '../contract.js';
import { ANALYZER_TOOLS, DUPLICATE_KIND } from '../registry/analyzers.js';
import { measurementNotes, measurementOf, partialInScopeOf } from './duplicationMeasured.js';
import { filesOf, grewOf, sessionPath } from './findingFacts.js';

/** The match a `platform-alternative` group carries: one function per platform, reported and never a failing duplicate. */
const PLATFORM_ALTERNATIVE = 'platform-alternative' satisfies DuplicateMatch;

/** The duplicate matches a side counts (a platform alternative is counted on its own, never as a duplicate). */
export type DuplicationMatch = Exclude<DuplicateMatch, typeof PLATFORM_ALTERNATIVE>;

export interface DuplicationSide {
    groups: number;
    members: number;
    byMatch: Record<DuplicationMatch, number>;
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
    /** A platform alternative nested in another one (`params.foldedInto`): that parent's group id. Listed, never counted. */
    foldedInto?: string;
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
    /** The languages with a measured file on either side (both sides' `measuredBy` rows); absent when the host's analyzer did not say. */
    languages?: string[];
    /** The host bound the tree-sitter port (either side's row): without it a JS/TS-only measurement says no port was bound. */
    syntaxBound?: true;
    /** Languages with files none of which could be measured on a side, and measured on neither; absent when there are none. */
    unmeasuredLanguages?: string[];
    /** The files measured in part on either side, one per path (the first row's entry); absent when there are none. */
    partialFiles?: PartlyMeasuredFile[];
    /**
     * The paths of {@link partialFiles} inside the touched scope (only when a scope is given); absent when there are none. Such a
     * file can hide a duplicate in its skipped code, so the summary names it; it never fails the gate on its own.
     */
    partialInScope?: string[];
    /**
     * Whole-tree `platform-alternative` groups, before and after, not counting a group folded into its platform-alternative parent
     * (`params.foldedInto`: one split counts once); present only when either side has one. Never failing.
     */
    platformAlternatives?: { before: number; after: number };
    /** After-side platform alternatives touching the scope (or named by the task), folded ones included: reported, never survivors. */
    alternatives?: DuplicationSurvivor[];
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

/** A duplicate group of one function per platform (`params.match` `platform-alternative`). */
const isPlatformAlternative = (f: DeltaFinding): boolean => f.ruleId === DUPLICATE_KIND && f.params.match === PLATFORM_ALTERNATIVE;

/**
 * Whether a platform alternative was folded into its parent on `side`. A persisting finding's `params` are the after side's, so
 * each side's fold state is read from that side's evidence (`Evidence.foldedInto`). A finding whose evidence never carries it
 * (stored before it did), or with no evidence on that side, falls back to `params.foldedInto`.
 */
function foldedOn(f: DeltaFinding, side: 'before' | 'after'): boolean {
    const own = f.evidence.filter((e) => e.side === side);
    if (own.length === 0 || !f.evidence.some((e) => e.foldedInto !== undefined)) return typeof f.params.foldedInto === 'string';
    return own.some((e) => e.foldedInto !== undefined);
}

/** An after-side duplicate group as the run left it. */
function survivorOf(f: DeltaFinding): DuplicationSurvivor {
    const { name, foldedInto } = f.params;
    return {
        match: String(f.params.match ?? 'unknown'), ...(name !== undefined ? { name: String(name) } : {}), members: memberRefs(f),
        lineage: f.lineage === 'introduced' || f.lineage === 'changed' ? f.lineage : 'persisting',
        ...(grewOf(f) ? { grew: true as const } : {}),
        ...(typeof foldedInto === 'string' ? { foldedInto } : {}),
    };
}

/**
 * The survivors that fail a gate: on a consolidation run every surviving copy; on any other run only the groups this run
 * introduced or grew (an old duplicate it merely touched is not its to fix).
 */
export function failingSurvivors(counts: DuplicationCounts, consolidation: boolean): DuplicationSurvivor[] {
    // A platform alternative never fails, even from counts built elsewhere (a host's own survivors list).
    const duplicates = counts.survivors.filter((s) => s.match !== PLATFORM_ALTERNATIVE);
    return consolidation ? duplicates : duplicates.filter((s) => s.lineage === 'introduced' || s.grew === true);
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
    Object.assign(out, measurementOf(delta.dimensions.flatMap((d) => d.measuredBy).filter((m) => m.tool === DUPLICATES_TOOL && m.status === 'ok')));
    const partialInScope = partialInScopeOf(out.partialFiles, wanted);
    if (partialInScope.length > 0) out.partialInScope = partialInScope;
    const platform = { before: 0, after: 0 };
    const alternatives: DuplicationSurvivor[] = [];
    for (const f of delta.dimensions.flatMap((d) => d.findings)) {
        const inScope = touching(f);
        if (isPlatformAlternative(f)) {
            // A group folded into its platform-alternative parent is part of that one split: listed, not counted (each side by its own fold).
            if (BEFORE_LINEAGES.has(f.lineage) && !foldedOn(f, 'before')) platform.before += 1;
            if (AFTER_LINEAGES.has(f.lineage)) {
                if (!foldedOn(f, 'after')) platform.after += 1;
                if (inScope || namedBy(f, nameSet)) alternatives.push(survivorOf(f));
            }
            continue;
        }
        if (BEFORE_LINEAGES.has(f.lineage)) {
            addTo(out.before, f);
            if (inScope) addTo(out.scopeBefore, f);
        }
        if (AFTER_LINEAGES.has(f.lineage)) {
            addTo(out.after, f);
            if (inScope) addTo(out.scopeAfter, f);
            if (f.ruleId === DUPLICATE_KIND && (inScope || namedBy(f, nameSet))) out.survivors.push(survivorOf(f));
        }
    }
    if (platform.before + platform.after > 0) {
        out.platformAlternatives = platform;
        out.alternatives = alternatives;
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
        + `unused files ${arrow(c.before.unusedFiles, c.after.unusedFiles)}.` + measurementNotes(c)
        + (c.platformAlternatives
            ? ` Platform alternatives (reported, not failing): ${arrow(c.platformAlternatives.before, c.platformAlternatives.after)}.`
            : '');
}

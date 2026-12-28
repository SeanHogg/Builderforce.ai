/**
 * analysis/duplicatesAnalyzer.ts — THE duplicates analyzer (AE-G090): the one place a tree becomes `duplicate-implementation`
 * findings, for every host (VSIX, cloud, CLI). Hosts supply only a {@link SideTree} (list + read one side's files) and an
 * optional {@link FingerprintCache}; detection is `@builderforce/code/duplicates`, so two hosts handed the same files give
 * identical findings. Never throws: a failure is a `failed` result (`timeout` when aborted), never zero findings.
 *
 * A finding's identity names its MEMBERS, one per copy (`path#name`; a group that gains or loses a copy is a different id, so
 * memory's lineage reads it `changed` grew / shrank, never `persisting`), and its anchor names the group (`${match}:${hash}`).
 * Editing one copy in place keeps its members, so memory pairs the two sides as `changed` without growth, which is never fresh.
 * A `platform-alternative` group (one function per platform) is an `info` finding: reported, never a failing duplicate.
 */

import { composeAnchor } from '@seanhogg/builderforce-memory/knowledge';
import {
    DUPLICATE_LANGUAGES, duplicateLanguageOf, findDuplicateGroups, JS_ONLY,
    type DuplicateGroup, type DuplicateMember, type FileFingerprint, type ParseProgram, type SyntaxParse,
} from '@builderforce/code/duplicates';
import { isTestSourcePath } from '@builderforce/code/parse';
import { createTimeBudget } from '@builderforce/code/schedule';
import { LANGUAGES_CLAIM, type AnalyzerFinding, type AnalyzerResult, type DeltaPorts, type PartlyMeasuredFile } from '../contract.js';
import { ANALYZER_TOOLS, DUPLICATE_KIND } from '../registry/analyzers.js';
import { DUPLICATES_VERSION, fingerprintOf, type FingerprintCache } from './duplicateFingerprints.js';
import { isDuplicateCandidatePath } from './duplicateScope.js';

export { DUPLICATES_VERSION, MAX_DUPLICATE_FILE_BYTES, memoryFingerprintCache, type FingerprintCache } from './duplicateFingerprints.js';

/** The longest the duplicates measurement runs (ms) before it hands the thread back for one event-loop lap. */
const DUPLICATES_YIELD_MS = 25;

type Side = 'before' | 'after';

export interface SideTree {
    /** Code file paths (root-relative, POSIX) on that side under the given dirs (`''` = whole tree). Non-candidate paths are ignored. */
    list(side: Side, dirs: readonly string[], signal?: AbortSignal): Promise<readonly string[]>;
    read(side: Side, path: string, signal?: AbortSignal): Promise<string | null>;
}

export interface DuplicatesOptions {
    dirs: readonly string[];
    cache?: FingerprintCache;
    /** The host's oxc binding (native in Node, wasm in a Worker): every host uses the same oxc version, so counts are identical. */
    parse: ParseProgram;
    /**
     * The host's tree-sitter binding (`duplicateSyntaxPort` in Node) for every other language (Rust, Python, Go, Java, C#, PHP,
     * Ruby, Kotlin, Swift, C, C++). Unbound (a Worker): JS/TS only, and the result's `languages` says so.
     */
    syntax?: SyntaxParse;
    signal?: AbortSignal;
    /**
     * Told why a measurement failed, and every time a file with syntax errors is measured: a rejected file contributes no units and
     * is never cached; a partly measured one keeps its clean units, is cached, and is reported on every measurement (hits too).
     */
    onError?: (error: unknown) => void;
}

/**
 * A group's members as identity strings, one per COPY: `path#name`, and `path#name~2`, `~3`... for a name repeated in one file. A
 * third copy added in a file that already holds one therefore changes the identity (the group grew), where bare paths would not.
 * `memberPath` cuts everything from `#`, so every consumer still reads the file.
 */
export function memberIdentities(members: readonly DuplicateMember[]): string[] {
    const seen = new Map<string, number>();
    return members.map((m) => {
        const base = `${m.path}#${m.name}`;
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return n === 1 ? base : `${base}~${n}`;
    }).sort();
}

/** One finding per group: identity = group + members, anchor = group, so growth reads `changed` and a removed group `resolved`. */
export function duplicateFindings(groups: readonly DuplicateGroup[], side: Side): AnalyzerFinding[] {
    return groups.map((g): AnalyzerFinding => {
        const members = memberIdentities(g.members);
        const platform = g.match === 'platform-alternative' && g.platform ? `${g.platform.axis}:${g.platform.alternatives.join(',')}` : undefined;
        return {
            kind: DUPLICATE_KIND,
            identity: {
                id: `${DUPLICATE_KIND}:${g.id}:${members.join('|')}`,
                anchor: composeAnchor(DUPLICATE_KIND, 1, 'group', g.id),
                anchorKind: 'group',
                members,
            },
            severity: g.match === 'platform-alternative' ? 'info' : 'error',
            confidence: 'measured',
            params: {
                match: g.match, members: g.members.length, lines: g.lines, ...(g.name ? { name: g.name } : {}), ...(platform ? { platform } : {}), ...(g.foldedInto ? { foldedInto: g.foldedInto } : {}),
            },
            // The fold state rides each side's evidence too: a persisting finding keeps only the after side's params.
            evidence: g.members.map((m) => ({ side, path: m.path, line: m.startLine, note: m.name, ...(g.foldedInto ? { foldedInto: g.foldedInto } : {}) })),
        };
    });
}

/** The detector languages a host binds: every one with the tree-sitter port, else JS/TS only (a result claims only those it measured). */
export const measuredLanguages = (opts: Pick<DuplicatesOptions, 'syntax'>): readonly string[] => (opts.syntax ? DUPLICATE_LANGUAGES : JS_ONLY);

interface LanguageClaim {
    /**
     * Every language with at least one measured file, bound or not: an unbound host (JS/TS only, no `syntaxBound`, so the summary
     * says no port was bound) names `js` only when a JS/TS file was measured, never as a floor.
     */
    languages: string[];
    /** Bound languages with at least one file, every one of which went unmeasured (its parse failed or its grammar did not load). */
    unmeasured: string[];
    /** The host bound the tree-sitter port (unbound: `languages` is JS/TS alone and the summary says no port was bound). */
    syntaxBound: boolean;
    /** The files measured in part, by path. */
    partialFiles: PartlyMeasuredFile[];
}

/**
 * What a measurement may claim. A language is named only when one of its files was measured (a partly measured file counts); a
 * grammar that did not load makes every file of its language unmeasured, and the summary names those as not measured. The claim is
 * exact on every host: JS/TS is claimed only when a JS/TS file was measured (a Rust-only tree never claims it, port bound or not).
 */
function claimOf(bound: readonly string[], syntaxBound: boolean, prints: readonly FileFingerprint[]): LanguageClaim {
    const measured = new Set<string>();
    const failed = new Set<string>();
    for (const p of prints) (p.parseErrors === undefined ? measured : failed).add(duplicateLanguageOf(p.path) ?? '');
    const unmeasured = bound.filter((l) => failed.has(l) && !measured.has(l));
    const languages = bound.filter((l) => measured.has(l));
    const partialFiles = prints.flatMap((p): PartlyMeasuredFile[] => (p.partial ? [{
        path: p.path, errorLine: p.partial.errorLine, skippedUnits: p.partial.skippedUnits,
        // Code lost outside any unit is not counted in `skippedUnits`, so that count is only a lower bound.
        ...(p.partial.errorRegions > 0 ? { lowerBound: true as const } : {}),
    }] : []));
    return { languages, unmeasured, syntaxBound, partialFiles };
}

interface Measurement extends LanguageClaim {
    findings: AnalyzerFinding[];
}

export async function collectFingerprints(tree: SideTree, side: Side, opts: DuplicatesOptions): Promise<FileFingerprint[]> {
    const listed = await tree.list(side, opts.dirs, opts.signal);
    const languages = measuredLanguages(opts);
    // Test files never join a group, so they are never read: their parse errors are not this measurement's to report.
    const paths = [...new Set(listed)].filter((path) => isDuplicateCandidatePath(path, languages) && !isTestSourcePath(path)).sort();
    const prints: FileFingerprint[] = [];
    // A large tree never blocks the host: one event-loop lap (timers, I/O, input) whenever a slice of work has passed.
    const budget = createTimeBudget({ budgetMs: DUPLICATES_YIELD_MS });
    for (const path of paths) {
        opts.signal?.throwIfAborted();
        const source = await tree.read(side, path, opts.signal);
        const print = source === null ? undefined : await fingerprintOf(path, source, opts);
        if (print) prints.push(print);
        await budget.pause();
    }
    opts.signal?.throwIfAborted();
    return prints;
}

function measureFingerprints(prints: FileFingerprint[], side: Side, opts: Pick<DuplicatesOptions, 'syntax'>): Measurement {
    return { findings: duplicateFindings(findDuplicateGroups(prints), side), ...claimOf(measuredLanguages(opts), opts.syntax !== undefined, prints) };
}

const result = (
    tool: string, status: AnalyzerResult['status'], reason?: string, findings: AnalyzerFinding[] = [], claim?: LanguageClaim,
): AnalyzerResult => ({
    tool, version: status === 'skipped' ? '' : DUPLICATES_VERSION, status, ...(reason ? { reason } : {}),
    ...(claim ? { languages: [...claim.languages], languagesClaim: LANGUAGES_CLAIM } : {}),
    ...(claim?.syntaxBound ? { syntaxBound: true as const } : {}),
    ...(claim && claim.unmeasured.length > 0 ? { unmeasuredLanguages: [...claim.unmeasured] } : {}),
    ...(claim && claim.partialFiles.length > 0 ? { partialFiles: claim.partialFiles } : {}),
    findings,
});

export function analyzeFingerprints(prints: FileFingerprint[], side: Side, opts: Pick<DuplicatesOptions, 'syntax'>): AnalyzerResult {
    const { findings, ...claim } = measureFingerprints(prints, side, opts);
    return result(ANALYZER_TOOLS.duplicates, 'ok', undefined, findings, claim);
}

export function duplicatesAnalyze(tree: SideTree, opts: DuplicatesOptions): NonNullable<DeltaPorts['analyze']> {
    return async (side, tool) => {
        if (tool !== ANALYZER_TOOLS.duplicates) return result(tool, 'skipped', 'not-bound');
        try {
            return analyzeFingerprints(await collectFingerprints(tree, side, opts), side, opts);
        } catch (error) {
            opts.onError?.(error);
            return result(tool, 'failed', opts.signal?.aborted ? 'timeout' : 'analyzer-threw');
        }
    };
}

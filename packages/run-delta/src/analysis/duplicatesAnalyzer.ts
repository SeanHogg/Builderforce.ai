/**
 * analysis/duplicatesAnalyzer.ts — THE duplicates analyzer (AE-G090): the one place a tree becomes `duplicate-implementation`
 * findings, for every host (VSIX, cloud, CLI). Hosts supply only a {@link SideTree} (list + read one side's files) and an
 * optional {@link FingerprintCache}; detection is `@builderforce/code/duplicates`, so two hosts handed the same files give
 * identical findings. Never throws: a failure is a `failed` result (`timeout` when aborted), never zero findings.
 *
 * A finding's identity names its MEMBERS, one per copy (`path#name`; a group that gains or loses a copy is a different id, so
 * memory's lineage reads it `changed` grew / shrank, never `persisting`), and its anchor names the group (`${match}:${hash}`).
 * Editing one copy in place keeps its members, so memory pairs the two sides as `changed` without growth, which is never fresh.
 */

import { composeAnchor, contentHash } from '@seanhogg/builderforce-memory/knowledge';
import { Lru } from '@builderforce/code/cache';
import {
    DETECTOR_VERSION, DUPLICATE_LANGUAGES, duplicateFingerprint, duplicateLanguageOf, findDuplicateGroups, JS_LANGUAGE, JS_ONLY, syntaxFingerprint,
    type DuplicateGroup, type DuplicateMember, type FileFingerprint, type ParseProgram, type SyntaxParse,
} from '@builderforce/code/duplicates';
import type { AnalyzerFinding, AnalyzerResult, DeltaPorts } from '../contract.js';
import { normalizeEol } from '../engine/text.js';
import { ANALYZER_TOOLS, DUPLICATE_KIND } from '../registry/analyzers.js';
import { isDuplicateCandidatePath } from './duplicateScope.js';

/** The fingerprint cache key's version: the detector's own, so bumping the detector invalidates every cached fingerprint. */
export const DUPLICATES_VERSION = `duplicates@${DETECTOR_VERSION}`;

/** A file larger than this (normalized text, in bytes) is never fingerprinted, on any host, so counts are identical everywhere. */
export const MAX_DUPLICATE_FILE_BYTES = 262_144;

type Side = 'before' | 'after';

const encoder = new TextEncoder();

export interface SideTree {
    /** Code file paths (root-relative, POSIX) on that side under the given dirs (`''` = whole tree). Non-candidate paths are ignored. */
    list(side: Side, dirs: readonly string[], signal?: AbortSignal): Promise<readonly string[]>;
    read(side: Side, path: string, signal?: AbortSignal): Promise<string | null>;
}

export interface FingerprintCache {
    get(key: string): Promise<FileFingerprint | undefined>;
    set(key: string, fp: FileFingerprint): Promise<void>;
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
     * Told why a measurement failed, and every time a file with syntax errors is measured (that file contributes no units and is
     * never cached; a failure still reports `failed`: this is where the cause goes).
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
        return {
            kind: DUPLICATE_KIND,
            identity: {
                id: `${DUPLICATE_KIND}:${g.id}:${members.join('|')}`,
                anchor: composeAnchor(DUPLICATE_KIND, 1, 'group', g.id),
                anchorKind: 'group',
                members,
            },
            severity: 'error',
            confidence: 'measured',
            params: { match: g.match, members: g.members.length, lines: g.lines, ...(g.name ? { name: g.name } : {}) },
            evidence: g.members.map((m) => ({ side, path: m.path, line: m.startLine, note: m.name })),
        };
    });
}

/** A count-bounded in-memory {@link FingerprintCache}: the one every host uses unless it persists fingerprints itself. */
export function memoryFingerprintCache(limit = 4000): FingerprintCache {
    const entries = new Lru<FileFingerprint>(limit);
    return {
        get: async (key) => entries.get(key),
        set: async (key, fp) => { entries.set(key, fp); },
    };
}

/** The detector languages a host binds: every one with the tree-sitter port, else JS/TS only (a result claims only those it measured). */
export const measuredLanguages = (opts: Pick<DuplicatesOptions, 'syntax'>): readonly string[] => (opts.syntax ? DUPLICATE_LANGUAGES : JS_ONLY);

/** One file through its language's front end: oxc for JS/TS, the tree-sitter port for the rest. */
function fingerprintFile(path: string, text: string, hash: string, opts: DuplicatesOptions): Promise<FileFingerprint> {
    if (duplicateLanguageOf(path) === JS_LANGUAGE || !opts.syntax) return duplicateFingerprint(path, text, hash, opts.parse, opts.onError);
    return syntaxFingerprint(path, text, hash, opts.syntax, opts.onError);
}

/** The fingerprint of one file: from the cache by content hash (and version), else computed and stored. Undefined for an oversized file. */
async function fingerprintOf(path: string, source: string, opts: DuplicatesOptions): Promise<FileFingerprint | undefined> {
    const { cache } = opts;
    const text = normalizeEol(source);
    const bytes = encoder.encode(text);
    if (bytes.length > MAX_DUPLICATE_FILE_BYTES) return undefined;
    const hash = contentHash(bytes);
    if (!cache) return fingerprintFile(path, text, hash, opts);
    // A non-JS key names its language: one text under two grammars (`x.c` and `x.h`) is two fingerprints. JS keys are unchanged.
    const language = duplicateLanguageOf(path);
    const key = language === JS_LANGUAGE ? `${hash}:${DUPLICATES_VERSION}` : `${hash}:${language}:${DUPLICATES_VERSION}`;
    const hit = await cache.get(key);
    if (hit) return { ...hit, path, units: hit.units.map((u) => ({ ...u, path })) };
    const fresh = await fingerprintFile(path, text, hash, opts);
    // A file the parser rejected was NOT measured: caching it would hide the error on every later measurement.
    if (fresh.parseErrors === undefined) await cache.set(key, fresh);
    return fresh;
}

/**
 * The languages a measurement may claim: the bound ones, minus any whose every file went unmeasured (a grammar that did not load
 * makes every file of its language unmeasured; the summary then never names it).
 */
function claimedLanguages(bound: readonly string[], prints: readonly FileFingerprint[]): string[] {
    const measured = new Set<string>();
    const failed = new Set<string>();
    for (const p of prints) (p.parseErrors === undefined ? measured : failed).add(duplicateLanguageOf(p.path) ?? '');
    return bound.filter((l) => measured.has(l) || !failed.has(l));
}

async function measure(tree: SideTree, side: Side, opts: DuplicatesOptions): Promise<{ findings: AnalyzerFinding[]; languages: string[] }> {
    const listed = await tree.list(side, opts.dirs, opts.signal);
    const languages = measuredLanguages(opts);
    const paths = [...new Set(listed)].filter((path) => isDuplicateCandidatePath(path, languages)).sort();
    const prints: FileFingerprint[] = [];
    for (const path of paths) {
        opts.signal?.throwIfAborted();
        const source = await tree.read(side, path, opts.signal);
        const print = source === null ? undefined : await fingerprintOf(path, source, opts);
        if (print) prints.push(print);
    }
    opts.signal?.throwIfAborted();
    return { findings: duplicateFindings(findDuplicateGroups(prints), side), languages: claimedLanguages(languages, prints) };
}

const result = (
    tool: string, status: AnalyzerResult['status'], reason?: string, findings: AnalyzerFinding[] = [], languages?: readonly string[],
): AnalyzerResult => ({
    tool, version: status === 'skipped' ? '' : DUPLICATES_VERSION, status, ...(reason ? { reason } : {}),
    ...(languages ? { languages: [...languages] } : {}), findings,
});

export function duplicatesAnalyze(tree: SideTree, opts: DuplicatesOptions): NonNullable<DeltaPorts['analyze']> {
    return async (side, tool) => {
        if (tool !== ANALYZER_TOOLS.duplicates) return result(tool, 'skipped', 'not-bound');
        try {
            const { findings, languages } = await measure(tree, side, opts);
            return result(tool, 'ok', undefined, findings, languages);
        } catch (error) {
            opts.onError?.(error);
            return result(tool, 'failed', opts.signal?.aborted ? 'timeout' : 'analyzer-threw');
        }
    };
}

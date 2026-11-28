import type { FindingIdentity } from '@seanhogg/builderforce-memory/knowledge';
import type { AnalyzerResult, AnalyzerRule } from './analyzers.js';
import type { Severity, UnresolvedFile } from './result.js';

/** One file of the run's change set (the `changeset:<runId>:<repo>` record, `runChangeSets.ts`). */
export interface ChangedFileInput {
    path: string;
    /** EOL-normalized sha256 (memory `contentHash`) at baseline; absent = did not exist. */
    beforeHash?: string;
    /** At finalization; absent = deleted. */
    afterHash?: string;
    attribution: 'run-authored' | 'run-modified-existing' | 'outside-run';
    status: string;
}

export interface RunChangeSetInput {
    runId: string;
    /** Autonomous runs are subject to the blocking policy; interactive runs never block. */
    mode: 'interactive' | 'autonomous';
    baseCommit?: string;
    /** HEAD at finalization moved to an unrelated branch ⇒ the whole delta is `not_comparable` (`head-switched`). */
    headSwitched?: boolean;
    /**
     * What the run set out to do. `consolidation` runs must leave tests unchanged (C8.2), so
     * `assertion-edited-with-impl` is an error for them. Absent = `standard`.
     */
    kind?: RunKind;
    /**
     * C8.3: the files or areas the run's plan / ticket named (root-relative POSIX: an exact file, a folder
     * ending in `/`, or a `*` / `**` glob). Absent = the run had no plan with named files, so scope drift is
     * not measured (never "no drift").
     */
    plannedPaths?: readonly string[];
    files: ChangedFileInput[];
}

export type RunKind = 'standard' | 'consolidation';

/** A side's text of one file. `undefined` text = the file does not exist on that side. */
export interface SideText {
    path: string;
    hash?: string;
    text?: string;
}

/** Per-side facts the host already holds (memory `Extracted` + the built graph's findings). */
export interface SideFacts {
    manifestGeneration: string;
    merkleRoot: string;
    /** Findings of the whole tree on this side (memory generic + pack rules), each with its identity. */
    findings: Array<{ identity: FindingIdentity; kind: string; severity: Severity; nodes: string[]; params: Record<string, string | number> }>;
    /** Root-relative file → its resolved imports (root-relative), for the impact set and centrality. */
    imports: ReadonlyMap<string, readonly string[]>;
    /** Root-relative file → numeric badges (complexity, lines, routes count, …) from the extractors. */
    badges: ReadonlyMap<string, Readonly<Record<string, number | string>>>;
    /** Producer versions for comparability (memory `comparable`). */
    meta: import('@seanhogg/builderforce-memory/knowledge').ComparabilityMeta;
    /**
     * Root-relative file → its FileFacts v3 (PRD 41 §B3: exports with signature hashes, calls with awaited/inLoop,
     * entry points with guard chains, capability imports, test facts), from the host's fact extractor. Optional: a host
     * without facts omits it and rules fall back to text. A rule reads it through `support/fileFacts.ts`; facts of a
     * different `extractor` tag on the two sides are not comparable (C9: put the tag in `meta`).
     */
    fileFacts?: ReadonlyMap<string, import('@seanhogg/builderforce-memory/knowledge').FileFacts>;
}

/** What a host supplies. Every method is side-explicit; nothing here touches I/O itself. */
export interface DeltaPorts {
    /** Text of the given paths on one side (C1 resolution: extract cache / git / pre-images; after = working tree). */
    texts(side: 'before' | 'after', paths: readonly string[]): Promise<Map<string, SideText | UnresolvedFile>>;
    /**
     * Facts and findings of one side. `before` is the after graph with the run's IN-RUN changed files only
     * (attribution `run-authored` / `run-modified-existing`) swapped to their before extracts; files changed
     * outside the run keep their current facts on both sides, so they never read as a run's change.
     */
    facts(side: 'before' | 'after'): Promise<SideFacts>;
    /** 90-day churn per file (commits touching it); empty map when unknown (blast radius uses 0). */
    churn(paths: readonly string[]): Promise<Map<string, number>>;
    /** Past blast-radius scores of this repo, for the percentile bands (C10). */
    pastScores(): Promise<number[]>;
    /**
     * L3 (B7): one analyzer's result on one side — the after side on the working tree, the before side from the
     * host's cache (by content hash) or the materialized before tree. Asked once per side for every
     * {@link AnalyzerRule} (the after side only for `sides: 'after'`). Absent = the host has no analyzer tier:
     * no analyzer row is consulted and the static-tier rules of the same ids stand.
     */
    analyze?(side: 'before' | 'after', tool: string): Promise<AnalyzerResult>;
}

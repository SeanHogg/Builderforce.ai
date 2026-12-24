import type { FindingIdentity } from '@seanhogg/builderforce-memory/knowledge';
import type { AnalyzerResult, AnalyzerStatus } from './analyzers.js';

export type Verdict = 'better' | 'worse' | 'same' | 'not_comparable' | 'not_measured';
/**
 * `present` = shown as "present now" WITHOUT lineage (C9): the finding's kind is not comparable for
 * this delta, or its file's before side could not be resolved. It never counts toward a verdict.
 */
export type Lineage = 'introduced' | 'resolved' | 'changed' | 'persisting' | 'present';
export type Severity = 'info' | 'warn' | 'error';

/** `security`, `performance`, `quality`, or one ISO/IEC 25010 sub-dimension `ilities.<char>`. */
export type DimensionId =
    | 'security'
    | 'performance'
    | 'quality'
    | 'ilities.functional-suitability'
    | 'ilities.compatibility'
    | 'ilities.interaction-capability'
    | 'ilities.reliability'
    | 'ilities.maintainability'
    | 'ilities.flexibility'
    | 'ilities.safety';

/** One piece of evidence. `path` is root-relative POSIX; lines are 1-based and informational (never in an identity). */
export interface Evidence {
    side: 'before' | 'after';
    path: string;
    line?: number;
    /** A short excerpt. Every string of a finding is redacted (`@builderforce/secret-redaction`) before it leaves the engine. */
    snippet?: string;
    /** e.g. a route key, a guard name, a metric id. */
    note?: string;
    /**
     * A duplicate group's member: on THIS side the group was folded into that platform-alternative parent (its group id). A
     * finding's `params` are one side's (the after side's when it persists), so each side's fold state travels on its evidence.
     */
    foldedInto?: string;
}

export interface DeltaFinding {
    identity: FindingIdentity;
    dimension: DimensionId;
    ruleId: string;
    ruleVersion: number;
    severity: Severity;
    lineage: Lineage;
    change?: 'grew' | 'shrank' | 'moved';
    /** `heuristic` renders with ≈ and never alone sets `worse` at error (C5 verdict rule). */
    confidence: 'measured' | 'heuristic';
    /** Stable reason/label params for the localized row (e.g. `{ route: 'POST /api/x', guard: 'requireAuth' }`). */
    params: Record<string, string | number>;
    evidence: Evidence[];
    waiver?: { by: string; reason: string; at: string };
}

export interface MetricDelta {
    metricId: string;
    /** null = not measured on that side. Quantized integers of `step` (B8.2). */
    before: number | null;
    after: number | null;
    /** Decimal step the integer values are expressed in (e.g. 0.01). */
    step: number;
    unit: string;
    betterWhen: 'lower' | 'higher';
    threshold: { warn: number; error: number; kind: 'abs' | 'pct' };
    /**
     * How a sampled metric's change was judged. `decision` is the D9.2 sequential test's (`sprt-sign` only): `reject`
     * (a decided change; it still needs its CI beyond ±warn) or `accept` (no change: within noise).
     */
    significance?: { method: 'wilcoxon-signed-rank' | 'sprt-sign' | 'none'; p?: number; ci?: [number, number]; decision?: 'reject' | 'accept' };
}

/**
 * What measured a dimension: a rule (`tool` = its id, `version` = its version) or an L3 analyzer (`tool` = the
 * analyzer, `version` = the tool's own version; `''` when it never started). `side` names the side a non-`ok`
 * analyzer entry is about (absent = both, or a rule). `pending`: an analyzer of a phase-1 delta (`ComputeOptions`) whose
 * run has not settled yet; the final delta replaces it.
 */
export interface MeasuredBy {
    tool: string;
    version: string;
    status: AnalyzerStatus | 'pending';
    reason?: string;
    side?: 'before' | 'after';
    /** Provenance: the dynamic-tier check that produced what this analyzer measured ({@link AnalyzerResult.producedBy}). */
    producedBy?: string;
    /** The languages with at least one measured file on this side, bound or not ({@link AnalyzerResult.languages}). */
    languages?: string[];
    /** The host bound the tree-sitter port ({@link AnalyzerResult.syntaxBound}). */
    syntaxBound?: true;
    /**
     * How {@link languages} was claimed ({@link AnalyzerResult.languagesClaim}). {@link LANGUAGES_CLAIM}: every language named had
     * a measured file, on every host. Absent (a row stored before v17, LANGUAGES_CLAIM): an unbound row's `['js']` is a floor, not proof
     * that a JS/TS file was measured, so it never hides another side's "JS/TS not measured".
     */
    languagesClaim?: typeof LANGUAGES_CLAIM;
    /** The languages it could not measure ({@link AnalyzerResult.unmeasuredLanguages}). */
    unmeasuredLanguages?: string[];
    /** The files it measured only in part ({@link AnalyzerResult.partialFiles}). */
    partialFiles?: PartlyMeasuredFile[];
}

/**
 * The claim version a result's `languages` is written under ({@link MeasuredBy.languagesClaim}): 2 = a language is named only when
 * one of its files was measured, bound host or not. Version 1 (unmarked) let an unbound host name `js` as a floor.
 */
export const LANGUAGES_CLAIM = 2 as const;

/** A file measured in part: its parse had a syntax error, so some of its code was skipped and the rest measured. */
export interface PartlyMeasuredFile {
    path: string;
    /** The 1-based line of the first syntax error. */
    errorLine: number;
    /** Units left out because the error touched them. */
    skippedUnits: number;
    /** The error also lost code outside any unit, which `skippedUnits` does not count: it is a lower bound. */
    lowerBound?: true;
}

export interface DimensionResult {
    id: DimensionId;
    verdict: Verdict;
    /** Reason codes (stable strings), localized at render: `static-only`, `rule-not-built`, `before-unresolved`, `heuristic`, … */
    reasons: string[];
    findings: DeltaFinding[];
    metrics: MetricDelta[];
    measuredBy: MeasuredBy[];
}

/** A file whose before side could not be resolved (C1), or that the delta excluded, and why. */
export interface UnresolvedFile {
    path: string;
    reason: 'preimage-too-large' | 'preimage-missing' | 'git-unavailable' | 'changed-ignored' | 'changed-outside-run' | 'submodule-moved' | 'binary';
}

export interface RunDelta {
    version: 1;
    runId: string;
    before: { manifestGeneration: string; merkleRoot: string; baseCommit?: string };
    after: { manifestGeneration: string; merkleRoot: string };
    impact: { changedFiles: string[]; renamed: Array<{ from: string; to: string }>; dependents: string[]; entryPoints: string[] };
    /**
     * Files the delta could not fully compare, with the reason. `changed-outside-run`, `binary`,
     * `changed-ignored` and `submodule-moved` files are outside the verdicts entirely. A file whose BEFORE
     * side is unresolved (`preimage-*`, `git-unavailable`) is still analyzed on its after side, and its
     * findings show with lineage `present`.
     */
    excluded: UnresolvedFile[];
    /** Sorted by dimension id. Every registered dimension is present, measured or not. */
    dimensions: DimensionResult[];
    /** Worst of dimensions by {@link HEADLINE_ORDER}. */
    headline: Verdict;
    /** The headline as a deterministic sentence MODEL (codes + counts); the UI renders it localized. */
    summary: HeadlineModel;
    /**
     * `score` is rounded to {@link BLAST_RADIUS_STEP}. `reasons` are codes (e.g. `insufficient-history`
     * when fewer than 5 past scores exist, so the band is `low` by default).
     */
    blastRadius: { score: number; band: 'low' | 'medium' | 'high'; formula: 'v1'; reasons: string[] };
    /**
     * Why finalization of an autonomous run is blocked (§12.5); empty = not blocked, and always empty for
     * interactive runs. Sorted codes, FAIL-CLOSED:
     *  - `<ruleId>`: a blocking rule has an introduced/changed ERROR finding;
     *  - `not-comparable:<ruleId>`: a blocking rule could not certify the run (its kind is not comparable,
     *    or it threw);
     *  - `head-switched`: HEAD moved to an unrelated branch, so no blocking rule ran.
     */
    blocking: string[];
    narrative?: { text: string; model: string; inputDigest: string };
    /**
     * The optional dynamic tier (C6.2, C8.4), one entry per check sorted by check: how it ended and WHO decided it ran
     * or not (D9.1 `scheduledBy`: policy, and a sampler's `p` and `seed`), so a stored delta replays the decision. In
     * the digest. Absent: the tier was not considered for this delta.
     */
    dynamic?: DynamicTierEntry[];
    /** sha256 of the canonical delta without `narrative` (B8.2: every number quantized). */
    digest: string;
}

/** One dynamic-tier check of a delta ({@link RunDelta.dynamic}). */
export interface DynamicTierEntry {
    check: string;
    status: 'ok' | 'failed' | 'skipped';
    reason?: string;
    tool: string;
    version: string;
    /** `dynamic/contract.ts` `DynamicScheduledBy`: who decided, and for a sampler (WS20) its model, `p`, `seed` and `wouldRun`. */
    scheduledBy: { policy: string; modelId?: string; modelVersion?: string; p?: number; seed?: number; wouldRun?: boolean };
}

/** worse > not_comparable > better > same > not_measured. */
export const HEADLINE_ORDER: readonly Verdict[] = ['worse', 'not_comparable', 'better', 'same', 'not_measured'];

/** The decimal step the blast-radius score is quantized to (B8.2). */
export const BLAST_RADIUS_STEP = 0.001;

/**
 * One clause of the headline sentence, e.g. quality · worse · `tests-weakened` · 2. `code` is a stable
 * reason code (a rule id, `tests-weakened`, `findings-resolved`, a comparability reason); never English.
 */
export interface HeadlineClause {
    dimension: DimensionId;
    verdict: Verdict;
    code: string;
    count: number;
}

/** "Worse: security (1 route lost its auth guard) and quality (2 tests weakened). Performance unchanged." as data. */
export interface HeadlineModel {
    verdict: Verdict;
    /** Dimensions that are `worse`, `not_comparable` or `better`, ordered by {@link HEADLINE_ORDER} then id. */
    clauses: HeadlineClause[];
    /** Dimensions whose verdict is `same`, sorted. */
    unchanged: DimensionId[];
    /** Dimensions whose verdict is `not_measured`, sorted. */
    notMeasured: DimensionId[];
}

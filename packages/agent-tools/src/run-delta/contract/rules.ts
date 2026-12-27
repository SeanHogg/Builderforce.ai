import type { FindingIdentity } from '@seanhogg/builderforce-memory/knowledge';
import type { AnalyzerRule } from './analyzers.js';
import type { ChangedFileInput, DeltaPorts, RunChangeSetInput, RunKind, SideFacts, SideText } from './inputs.js';
import type { DeltaRegistries } from './registries.js';
import type { DimensionId, Evidence, MetricDelta, Severity } from './result.js';

/** Which fact kinds a rule reads (B1). `content` = the normalized bytes; cutoff never applies. */
export type FactKind = 'structure' | 'body' | 'content';

/**
 * What a rule sees: both sides of the run's changed files, already resolved, EOL-normalized (LF) and
 * stripped of excluded files. Both maps are keyed by the file's LOGICAL path — its after-side path — so
 * a renamed file's before text sits under its new path (its `SideText.path` keeps the old one). Anchors
 * use the logical path; evidence uses `SideText.path`.
 */
export interface RuleInput {
    /** In-run files, sorted by path; a rename is one entry at its new path with status `renamed`. */
    changed: readonly ChangedFileInput[];
    before: ReadonlyMap<string, SideText>;
    after: ReadonlyMap<string, SideText>;
    beforeFacts: SideFacts;
    afterFacts: SideFacts;
    /** Repo overrides from `.builderforce/delta.json` merged over the built-in registries (BEFORE side; see {@link DimensionRegistry}). */
    registries: DeltaRegistries;
    /** {@link RunChangeSetInput.kind}, defaulted to `standard`. */
    runKind: RunKind;
    /** {@link RunChangeSetInput.plannedPaths}, normalized; absent = no plan (C8.3 not measured). */
    plannedPaths?: readonly string[];
    /** 90-day churn per changed file ({@link DeltaPorts.churn}, already fetched for the blast radius); empty = unknown. */
    churn: ReadonlyMap<string, number>;
}

/** A rule's raw output on ONE side, before lineage. */
export interface RuleFinding {
    identity: FindingIdentity;
    severity: Severity;
    confidence: 'measured' | 'heuristic';
    params: Record<string, string | number>;
    evidence: Evidence[];
}

export interface DeltaRule {
    id: string;
    version: number;
    dimension: DimensionId;
    reads: readonly FactKind[];
    /**
     * C9: the `ComparabilityMeta.tools` names (tools or upstream rules) whose version change, absence on
     * one side or failure makes this rule's kind `not_comparable`. Default `[id]`. Every other meta reason
     * (extractor, scope, repo, branch, truncation) gates only rules that read extracted facts (`structure`
     * / `body`) or are `global`: a `content` rule re-reads both sides' bytes itself, so only `head-switched`
     * stops it.
     */
    producers?: readonly string[];
    /**
     * C2: `impact` (default) rules read only the changed files. `global` rules read the whole tree
     * (`SideFacts.findings`); their `changed`/`persisting` findings are kept only when they touch the
     * impact set, while `introduced`/`resolved` are kept anywhere.
     */
    scope?: 'impact' | 'global';
    /**
     * Whether the rule can measure this run at all (e.g. `out-of-scope-change` needs the run's plan). False ⇒
     * the rule does not run, is listed in `measuredBy` as `skipped` with {@link DeltaRule.skipReason}, and does
     * not count as a measurement of its dimension. Absent = always applies.
     */
    applies?(input: RuleInput): boolean;
    /** The reason code recorded when {@link applies} is false (default `not-applicable`). */
    skipReason?: string;
    /** Findings of each side; lineage is computed by the engine, never by the rule. Pure. */
    derive(input: RuleInput): { before: RuleFinding[]; after: RuleFinding[] };
}

export interface MetricRule {
    id: string;
    version: number;
    dimension: DimensionId;
    /** As {@link DeltaRule.reads}: decides which comparability reasons gate the metric. */
    reads: readonly FactKind[];
    /** As {@link DeltaRule.producers}. Default `[id]`. */
    producers?: readonly string[];
    derive(input: RuleInput): MetricDelta[];
}

/**
 * The registry a delta runs with. SECURITY: a host merging a repo's `.builderforce/delta.json`
 * (`withOverrides`) MUST read that file from the run's BEFORE side, never the working tree: a run must
 * not be able to weaken its own gate. A change to the file within the run is itself the blocking
 * `delta-config-changed` finding.
 */
export interface DimensionRegistry {
    dimensions: readonly DimensionId[];
    rules: readonly DeltaRule[];
    metrics: readonly MetricRule[];
    /** L3 analyzer rows (B7). Absent = none. */
    analyzers?: readonly AnalyzerRule[];
    registries: DeltaRegistries;
}

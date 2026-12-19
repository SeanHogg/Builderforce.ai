/**
 * run-delta/ruleCoverage.ts — which rule ids a {@link RunDelta} actually MEASURED, read from the delta's own record of what ran
 * (`DimensionResult.measuredBy`, its comparability reasons) and the registry's producer data (`BUILT_IN_RULES`' `producers` /
 * `reads` / `scope`, `ANALYZER_RULES`' kinds, `FACT_FINDING_KINDS`). No second rule list: the standards ledger asks it so a rule
 * that never ran, was skipped (`layer-boundary` with no layers declared), threw, was not comparable, or whose analyzer was
 * absent, pending or failed, never reads as a PASS.
 *
 * A kind is measured when:
 *   - its L3 analyzer row measured it this run (an `ok` run, no non-`ok` run of the tool in the kind's dimension, and none of
 *     the tool's comparability reasons — the same gate the analyzer tier applies); or
 *   - its static rule ran `ok` and none of the delta's comparability reasons gates it (`reasonsFor`, the engine's own routing).
 * A facts-tier kind (`clone-group`, `unused-*`: read from a review graph) is vouched only by its analyzer: the side facts never
 * say a graph was extracted with that producer (the static session's facts are empty), so its static row alone proves nothing.
 * `head-switched` measured nothing. Pure.
 */

import type { DimensionResult, RunDelta } from './contract.js';
import { isComparabilityReason, reasonsFor } from './engine/comparability.js';
import { ANALYZER_RULES } from './registry/analyzers.js';
import { FACT_FINDING_KINDS } from './rules/factFindings.js';
import { BUILT_IN_METRICS, BUILT_IN_RULES } from './rules/index.js';

const STATIC_RULES = new Map([...BUILT_IN_RULES, ...BUILT_IN_METRICS].map((rule) => [rule.id, rule]));

function dimensionOf(delta: RunDelta, id: string | undefined): DimensionResult | undefined {
    return id === undefined ? undefined : delta.dimensions.find((d) => d.id === id);
}

/** The comparability reasons of one dimension (its verdict reasons hold them after `not-comparable`). */
const gatesOf = (dimension: DimensionResult): string[] => dimension.reasons.filter(isComparabilityReason);

function analyzerMeasured(delta: RunDelta, ruleId: string): boolean {
    for (const row of ANALYZER_RULES) {
        const kind = row.kinds[ruleId];
        const dimension = kind && dimensionOf(delta, kind.dimension);
        if (!dimension) continue;
        const runs = dimension.measuredBy.filter((m) => m.tool === row.tool);
        if (!runs.some((m) => m.status === 'ok') || runs.some((m) => m.status !== 'ok')) continue;
        const gated = reasonsFor({ id: row.tool, reads: ['content'], producers: [row.tool] }, gatesOf(dimension)).length > 0
            || dimension.reasons.includes(`analyzer-data-stale:${row.tool}`);
        if (!gated) return true;
    }
    return false;
}

function staticMeasured(delta: RunDelta, ruleId: string): boolean {
    const rule = STATIC_RULES.get(ruleId);
    if (!rule || ruleId in FACT_FINDING_KINDS) return false;
    const dimension = dimensionOf(delta, rule.dimension);
    if (!dimension?.measuredBy.some((m) => m.tool === ruleId && m.status === 'ok')) return false;
    return reasonsFor(rule, gatesOf(dimension)).length === 0;
}

/** The ids among `ruleIds` the delta did NOT measure (in the order given, unique). */
export function unmeasuredRules(delta: RunDelta, ruleIds: Iterable<string>): string[] {
    const switched = delta.dimensions.some((d) => d.reasons.includes('head-switched'));
    return [...new Set(ruleIds)].filter((id) => switched || !(analyzerMeasured(delta, id) || staticMeasured(delta, id)));
}

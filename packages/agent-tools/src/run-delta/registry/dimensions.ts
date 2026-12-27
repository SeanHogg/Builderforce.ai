/**
 * registry/dimensions.ts — every registered dimension (C4: all are present in a delta, measured or
 * not) and the built-in {@link DimensionRegistry}. A dimension with no rule row (none in the built-in
 * registry since WS9; a host registry may drop rows) reports `not_measured` / `rule-not-built`.
 */

import type { DeltaRegistries, DimensionId, DimensionRegistry } from '../contract.js';
import { registerRules } from '../../scan/registry.mjs';
import { SKIPPED_RUN_DELTA_RULES } from '../../scan/scope.js';
import { BUILT_IN_METRICS, BUILT_IN_RULES } from '../rules/index.js';
import { ANALYZER_RULES } from './analyzers.js';
import { DEFAULT_REGISTRIES } from './defaults.js';

export const ALL_DIMENSIONS: readonly DimensionId[] = [
    'ilities.compatibility',
    'ilities.flexibility',
    'ilities.functional-suitability',
    'ilities.interaction-capability',
    'ilities.maintainability',
    'ilities.reliability',
    'ilities.safety',
    'performance',
    'quality',
    'security',
];

/** Keep the analysis scope separate from the lineage scope on a DeltaRule. */
export const DELTA_ANALYSIS_ROWS = registerRules(BUILT_IN_RULES.map(rule => ({
    id: rule.id,
    scope: Object.hasOwn(SKIPPED_RUN_DELTA_RULES, rule.id) ? 'diff' as const : 'repo' as const,
    requiresIndex: rule.reads.includes('structure'),
    rule,
})));
const registeredRules = DELTA_ANALYSIS_ROWS.map(row => row.rule);

/** The built-in registry, with `registries` replaced when a repo's overrides were merged. */
export function defaultDimensionRegistry(registries: DeltaRegistries = DEFAULT_REGISTRIES): DimensionRegistry {
    return { dimensions: ALL_DIMENSIONS, rules: registeredRules, metrics: BUILT_IN_METRICS, analyzers: ANALYZER_RULES, registries };
}

/**
 * efficiency/finding.ts — the ONE constructor of an {@link EfficiencyFinding}: its identity is composed by the same
 * `ruleIdentity` every delta rule uses (`rules/support/identity.ts`), anchored on the finding's location, so the same waste in
 * two runs has the same anchor.
 */

import type { AnchorKind } from '@seanhogg/builderforce-memory/knowledge';
import type { Severity } from '../contract.js';
import { ruleIdentity, type RuleRef } from '../rules/support/identity.js';
import type { EfficiencyFinding } from './contract.js';

/** The location of a finding about the run as a whole. */
export const RUN_LOCATION = 'run';

/** The finding's severity is the rule row's `severity` (data, never chosen per finding). */
export function efficiencyFinding(
    rule: RuleRef & { severity: Severity },
    location: string,
    params: Record<string, string | number>,
    opts: { anchorKind?: AnchorKind } = {},
): EfficiencyFinding {
    return {
        ruleId: rule.id,
        identity: ruleIdentity(rule, opts.anchorKind ?? 'group', location, { members: [location] }),
        location,
        severity: rule.severity,
        confidence: 'measured',
        params,
    };
}

/** A sum independent of the order its terms arrive in (sorted first), so a shuffled trace sums to the same float. */
export function stableSum(values: readonly number[]): number {
    return [...values].sort((a, b) => a - b).reduce((s, v) => s + v, 0);
}

/** A ratio or ms value rounded for params (4 decimals), so a rendered finding never carries float noise. */
export const roundParam = (value: number): number => Math.round(value * 10_000) / 10_000;

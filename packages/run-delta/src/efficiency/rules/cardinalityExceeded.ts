/**
 * efficiency/rules/cardinalityExceeded.ts — `efficiency.cardinality-exceeded`: an operation ran more often than its declared
 * scope allows (a once-per-run start/compose re-running on every checkpoint tick). The rule sees ONLY operations that emit
 * spans: a per-run cache rebuilt every step is visible here only if that rebuild emits a span of its own.
 *
 * The allowed count of a scope: `run` → exactly 1; `invocation` → `trace.invocations` (a durable host re-entering the run);
 * `step` → `trace.stepAttempts` when the host counted them, else `trace.steps`; `turn` → `trace.turns`; `call` → `trace.calls`; `unbounded` → no limit. A scope whose count is absent from the trace leaves that
 * operation UNMEASURED (`count-absent:<scope>`), never passed. An operation with no declared scope is skipped here; it is
 * `efficiency.undeclared-operation`'s finding.
 */

import { compareStr } from '../../engine/text.js';
import type { EfficiencyFinding, EfficiencyRule, EfficiencyRuleResult, OperationScope, RunTrace } from '../contract.js';
import { operationKey } from '../contract.js';
import { efficiencyFinding } from '../finding.js';

/** The allowed count per scope, as data; `undefined` ⇒ not measured; `Infinity` ⇒ no limit. */
const ALLOWED: Readonly<Record<OperationScope, (trace: RunTrace) => number | undefined>> = {
    run: () => 1,
    invocation: (t) => t.invocations,
    step: (t) => t.stepAttempts ?? t.steps,
    turn: (t) => t.turns,
    call: (t) => t.calls,
    unbounded: () => Number.POSITIVE_INFINITY,
};

/** How many spans each operation key has. */
export function operationCounts(trace: Pick<RunTrace, 'spans'>): Map<string, number> {
    const counts = new Map<string, number>();
    for (const span of trace.spans) {
        const key = operationKey(span);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
}

export const cardinalityExceeded: EfficiencyRule<'trace' | 'scopes'> = {
    id: 'efficiency.cardinality-exceeded',
    version: 1,
    severity: 'error',
    needs: ['trace', 'scopes'],
    derive({ trace, scopes }) {
        const findings: EfficiencyFinding[] = [];
        const unmeasured: NonNullable<EfficiencyRuleResult['unmeasured']> = [];
        const keys = [...operationCounts(trace)].sort((a, b) => compareStr(a[0], b[0]));
        for (const [key, observed] of keys) {
            const scope = scopes[key];
            if (scope === undefined) continue;
            const allowed = ALLOWED[scope](trace);
            if (allowed === undefined) unmeasured.push({ reason: `count-absent:${scope}`, location: key });
            else if (observed > allowed) findings.push(efficiencyFinding(cardinalityExceeded, key, { scope, observed, allowed }));
        }
        return { findings, unmeasured };
    },
};

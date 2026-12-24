/**
 * efficiency/rules/orchestrationShare.ts — `efficiency.orchestration-share`: the run spent more orchestration (non-model) time
 * than its budget.
 *
 * TOP-LEVEL SPANS: a span with no `op` is a stage's own span and covers every operation span inside it, so only those are
 * summed for the run's total (an op span is nested in its stage; adding it would count its time twice). Model time is the sum
 * of the spans marked `model: true` at any level (a `kernel.model_request` op span is model time inside the top-level
 * `kernel` span). Orchestration = total − model, floored at 0. A trace with no top-level span is not measured
 * (`no-top-level-spans`); an absent `budgets.orchestrationP50Ms` is not measured (`budget-absent`).
 *
 * One run gives one value; {@link orchestrationP50Ms} takes the p50 over many runs with THE shared nearest-rank percentile
 * (`@builderforce/code/measure` `percentile`), the one the bench and the workflow summaries report p50s with.
 */

import { percentile } from '@builderforce/code/measure';
import type { EfficiencyRule, RunTrace } from '../contract.js';
import { efficiencyFinding, roundParam, RUN_LOCATION, stableSum } from '../finding.js';

/** One run's orchestration ms, or `undefined` when the trace has no top-level span. Order-independent. */
export function orchestrationMs(trace: Pick<RunTrace, 'spans'>): number | undefined {
    const topLevel = trace.spans.filter((s) => !s.op);
    if (topLevel.length === 0) return undefined;
    const total = stableSum(topLevel.map((s) => s.ms));
    const model = stableSum(trace.spans.filter((s) => s.model).map((s) => s.ms));
    return Math.max(0, total - model);
}

/** The p50 orchestration ms over many runs (runs with no top-level span are skipped); `undefined` when none measured. */
export function orchestrationP50Ms(traces: readonly Pick<RunTrace, 'spans'>[]): number | undefined {
    const values = traces.map(orchestrationMs).filter((v): v is number => v !== undefined);
    return values.length === 0 ? undefined : percentile(values, 50);
}

export const orchestrationShare: EfficiencyRule<'trace' | 'budgets'> = {
    id: 'efficiency.orchestration-share',
    version: 1,
    severity: 'warn',
    needs: ['trace', 'budgets'],
    derive({ trace, budgets }) {
        const budget = budgets.orchestrationP50Ms;
        if (budget === undefined) return { findings: [], unmeasured: [{ reason: 'budget-absent' }] };
        const observed = orchestrationMs(trace);
        if (observed === undefined) return { findings: [], unmeasured: [{ reason: 'no-top-level-spans' }] };
        if (observed <= budget) return { findings: [] };
        return { findings: [efficiencyFinding(orchestrationShare, RUN_LOCATION, { observedMs: roundParam(observed), budgetMs: budget })] };
    },
};

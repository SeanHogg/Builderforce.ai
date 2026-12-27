/**
 * efficiency/rules/orchestrationShare.ts — `efficiency.orchestration-share`: the run spent more orchestration (non-model) time
 * than its budget.
 *
 * ORCHESTRATION = the time the run's stages cover, less the model time inside it. A stage's own span is one with no `op`; stage
 * spans nest and overlap (a tool's `dispatch` and the `finish` checks run inside the `kernel` span, parallel tool calls beside each
 * other), so their UNION is measured, each millisecond once. Operation spans add nothing: only those marked `model: true` are read,
 * and the union of those is what is taken away.
 *
 * TOOL TIME IS INCLUDED. The budget is defined as non-model time (`EfficiencyBudgets.orchestrationP50Ms`), and a span is either
 * model time or orchestration (`TraceSpan.model`), so what a tool, a sub-agent or a person's answer took inside the kernel span
 * counts, once. The bench's overhead (end to end less model time) reads it the same way.
 *
 * NOT MEASURED, never 0: a trace with no stage span (`no-top-level-spans`); one that dropped spans (`spans-dropped`); one with a
 * model request that no span of its own stage holds from start to end (`stage-span-missing`: the stage is still open, as the kernel
 * loop is while the run asks about itself; a request that begins in the millisecond the last loop closed is the next loop's). An
 * absent `budgets.orchestrationP50Ms` is not measured either (`budget-absent`).
 *
 * A span with no `startedAt` cannot be placed. A trace holding one (a handed-in trace; a run's own spans are always timed) is read
 * as spans that do not overlap: their sum, less the model spans' sum, with each model request's stage only required to be present.
 *
 * One run gives one value; {@link orchestrationP50Ms} takes the p50 over many runs with THE shared nearest-rank percentile
 * (`@builderforce/code/measure` `percentile`), the one the bench and the workflow summaries report p50s with.
 */

import { percentile } from '@builderforce/code/measure';
import type { EfficiencyRule, RunTrace, TraceSpan } from '../contract.js';
import { efficiencyFinding, roundParam, RUN_LOCATION, stableSum } from '../finding.js';
import { holds, lengthOf, unionOf, type Interval } from '../intervals.js';

type MeasuredTrace = Pick<RunTrace, 'spans' | 'spansDropped'>;

const STAGE_SPAN_MISSING = { unmeasured: 'stage-span-missing' };

const intervalsOf = (spans: readonly TraceSpan[]): Interval[] => spans.map(({ startedAt = 0, ms }) => ({ start: startedAt, end: startedAt + ms }));
const sumOf = (spans: readonly TraceSpan[]): number => stableSum(spans.map((s) => s.ms));

/** One run's orchestration ms, or why the trace does not say it. Order-independent. */
function measureOrchestration(trace: MeasuredTrace): { ms: number } | { unmeasured: string } {
    const stages = trace.spans.filter((s) => !s.op);
    if (stages.length === 0) return { unmeasured: 'no-top-level-spans' };
    if (trace.spansDropped) return { unmeasured: 'spans-dropped' };
    const model = trace.spans.filter((s) => s.model);
    const timed = [...stages, ...model].every((s) => s.startedAt !== undefined);
    for (const stage of new Set(model.map((s) => s.stage))) {
        const own = stages.filter((s) => s.stage === stage);
        if (own.length === 0) return STAGE_SPAN_MISSING;
        if (timed && !holds(unionOf(intervalsOf(own)), unionOf(intervalsOf(model.filter((s) => s.stage === stage))))) return STAGE_SPAN_MISSING;
    }
    if (!timed) return { ms: Math.max(0, sumOf(stages) - sumOf(model)) };
    // Every model interval lies inside a stage's, so the difference is what the stages cover outside the model's time.
    return { ms: Math.max(0, lengthOf(unionOf(intervalsOf(stages))) - lengthOf(unionOf(intervalsOf(model)))) };
}

/** One run's orchestration ms, or `undefined` when the trace does not measure it. */
export function orchestrationMs(trace: MeasuredTrace): number | undefined {
    const measured = measureOrchestration(trace);
    return 'ms' in measured ? measured.ms : undefined;
}

/** The p50 orchestration ms over many runs (runs that do not measure it are skipped); `undefined` when none measured. */
export function orchestrationP50Ms(traces: readonly MeasuredTrace[]): number | undefined {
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
        const measured = measureOrchestration(trace);
        if ('unmeasured' in measured) return { findings: [], unmeasured: [{ reason: measured.unmeasured }] };
        const observed = measured.ms;
        if (observed <= budget) return { findings: [] };
        return { findings: [efficiencyFinding(orchestrationShare, RUN_LOCATION, { observedMs: roundParam(observed), budgetMs: budget })] };
    },
};

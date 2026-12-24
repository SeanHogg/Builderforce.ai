/**
 * efficiency/rules/sinkWriteAmplification.ts — `efficiency.sink-write-amplification`: the host wrote telemetry more often than
 * the run's budget, e.g. one DB row per closed span. The default budget is {@link DEFAULT_TELEMETRY_WRITES_PER_RUN}: one
 * write per RUN, because the spans travel with the run and are delivered once in the final outcome payload.
 *
 * `trace.telemetryWrites` counts ONLY telemetry/span persistence writes. Checkpoint saves (the run's state, one per tick) are
 * never counted, so a run that yields across many ticks is not amplification. An absent `trace.telemetryWrites` is not
 * measured (`telemetry-writes-absent`), never 0.
 */

import { DEFAULT_TELEMETRY_WRITES_PER_RUN, type EfficiencyRule } from '../contract.js';
import { efficiencyFinding, RUN_LOCATION } from '../finding.js';

export const sinkWriteAmplification: EfficiencyRule<'trace'> = {
    id: 'efficiency.sink-write-amplification',
    version: 1,
    severity: 'error',
    needs: ['trace'],
    derive({ trace, budgets }) {
        const observed = trace.telemetryWrites;
        if (observed === undefined) return { findings: [], unmeasured: [{ reason: 'telemetry-writes-absent' }] };
        const budget = budgets?.telemetryWritesPerRun ?? DEFAULT_TELEMETRY_WRITES_PER_RUN;
        if (observed <= budget) return { findings: [] };
        return { findings: [efficiencyFinding(sinkWriteAmplification, RUN_LOCATION, { observed, budget })] };
    },
};

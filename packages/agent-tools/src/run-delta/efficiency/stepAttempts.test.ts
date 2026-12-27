/**
 * `RunTrace.stepAttempts`: the count a `step`-scoped operation is held to when the host counted its step attempts (a step re-entered
 * after a tick ended before it advanced). `steps` stays the run's real step count; an absent `stepAttempts` falls back to it.
 */
import { describe, expect, it } from 'vitest';
import type { OperationScopes, RunTrace, TraceSpan } from './contract.js';
import { analyzeRunEfficiency } from './registry.js';

const CARDINALITY = 'efficiency.cardinality-exceeded';
const SCOPES: OperationScopes = { finish: 'step', settle: 'run' };
const span = (stage: string, step: number): TraceSpan => ({ stage, ms: 1, step });

/** One step, its `finish` run twice (one per attempt). */
const retriedStep = (over: Partial<RunTrace> = {}): RunTrace => ({ spans: [span('finish', 0), span('finish', 0)], steps: 1, ...over });

const cardinality = (trace: RunTrace) =>
    analyzeRunEfficiency({ trace, scopes: SCOPES }).findings.filter((f) => f.ruleId === CARDINALITY).map((f) => [f.location, f.params]);

describe('stepAttempts: the step scope allowance', () => {
    it('a step-scoped operation re-run once per attempt is within scope when the attempts are counted', () => {
        expect(cardinality(retriedStep({ stepAttempts: 2 }))).toEqual([]);
    });

    it('regression: without the attempts, the same trace is held to the real steps (the field is additive)', () => {
        expect(cardinality(retriedStep())).toEqual([['finish', { scope: 'step', observed: 2, allowed: 1 }]]);
    });

    it('a stage doubled past the attempts is still an error, its allowance the attempts', () => {
        const trace = retriedStep({ stepAttempts: 2, spans: [span('finish', 0), span('finish', 0), span('finish', 0)] });
        expect(cardinality(trace)).toEqual([['finish', { scope: 'step', observed: 3, allowed: 2 }]]);
    });

    it('the attempts alone measure the step scope (steps absent is not unmeasured when the attempts are counted)', () => {
        const { steps: _steps, ...noSteps } = retriedStep({ stepAttempts: 2 });
        const report = analyzeRunEfficiency({ trace: noSteps, scopes: SCOPES });
        expect(report.unmeasured.filter((u) => u.ruleId === CARDINALITY && u.reason === 'count-absent:step')).toEqual([]);
    });

    it('both absent leaves the step scope unmeasured, never passed', () => {
        const { steps: _steps, ...noCounts } = retriedStep();
        const report = analyzeRunEfficiency({ trace: noCounts, scopes: SCOPES });
        expect(report.unmeasured).toEqual(expect.arrayContaining([{ ruleId: CARDINALITY, reason: 'count-absent:step', location: 'finish' }]));
    });
});

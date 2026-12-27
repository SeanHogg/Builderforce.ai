/**
 * regression: orchestration time is stage time minus model time, so a trace that lacks the stage span the model time ran in read as
 * (almost) no orchestration. A run in one kernel loop closes its only `kernel` span at its end: asked about itself mid-run, or past
 * the span cap, it reported near 0 ms and passed its budget. Such a trace is now unmeasured, never 0.
 */
import { describe, expect, it } from 'vitest';
import type { RunTrace, TraceSpan } from './contract.js';
import { analyzeRunEfficiency } from './index.js';
import { orchestrationMs, orchestrationP50Ms, orchestrationShare } from './rules/orchestrationShare.js';

const stage = (name: string, startedAt: number, ms: number): TraceSpan => ({ stage: name, startedAt, ms });
const request = (startedAt: number, ms: number): TraceSpan => ({ stage: 'kernel', op: 'model_request', model: true, startedAt, ms });
const OPENING = [stage('start', 0, 40), stage('compose', 40, 60)];
const REQUESTS = [request(110, 200), request(400, 200)];

const judge = (trace: RunTrace, orchestrationP50Ms = 1) => {
    const report = analyzeRunEfficiency({ trace, budgets: { orchestrationP50Ms } });
    return {
        reasons: report.unmeasured.filter((u) => u.ruleId === orchestrationShare.id).map((u) => u.reason),
        findings: report.findings.filter((f) => f.ruleId === orchestrationShare.id).map((f) => f.params),
        measured: report.measured.includes(orchestrationShare.id),
    };
};
const unmeasured = (reason: string) => ({ reasons: [reason], findings: [], measured: false });

describe('regression: orchestration time a trace does not hold is unmeasured, never 0', () => {
    it('a run asking about itself inside its one kernel loop: the kernel span is still open', () => {
        const midRun = { spans: [...OPENING, ...REQUESTS] };
        expect(orchestrationMs(midRun)).toBeUndefined();
        expect(judge(midRun)).toEqual(unmeasured('stage-span-missing'));
    });

    it('a run with a kernel span per step, asked mid-step: the earlier spans do not cover the request of the open one', () => {
        const midStep = { spans: [...OPENING, stage('kernel', 100, 250), ...REQUESTS] };
        expect(orchestrationMs(midStep)).toBeUndefined();
        expect(judge(midStep)).toEqual(unmeasured('stage-span-missing'));
    });

    it('a trace that dropped spans: the model time it holds is a partial sum', () => {
        const cut = { spans: [...OPENING, stage('kernel', 100, 600), request(110, 200)], spansDropped: 1 };
        expect(orchestrationMs(cut)).toBeUndefined();
        expect(judge(cut)).toEqual(unmeasured('spans-dropped'));
    });

    it('the ended run is measured, in one kernel loop or one per step, in any span order', () => {
        const oneLoop = { spans: [...REQUESTS, ...OPENING, stage('kernel', 100, 600)] };
        expect(orchestrationMs(oneLoop)).toBe(300);
        expect(judge(oneLoop, 299)).toEqual({ reasons: [], findings: [{ observedMs: 300, budgetMs: 299 }], measured: true });
        const perStep = { spans: [stage('kernel', 390, 220), ...REQUESTS, stage('kernel', 100, 250), ...OPENING], spansDropped: 0 };
        expect(orchestrationMs(perStep)).toBe(170);
    });

    it('the p50 over runs leaves an unmeasured run out instead of pulling the median to 0', () => {
        const ended = { spans: [...OPENING, ...REQUESTS, stage('kernel', 100, 600)] };
        expect(orchestrationP50Ms([{ spans: [...OPENING, ...REQUESTS] }, ended, { ...ended, spansDropped: 3 }])).toBe(300);
        expect(orchestrationP50Ms([{ spans: [...OPENING, ...REQUESTS] }])).toBeUndefined();
    });
});

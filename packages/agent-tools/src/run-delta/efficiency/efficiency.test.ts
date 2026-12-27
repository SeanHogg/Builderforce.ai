import { describe, expect, it } from 'vitest';
import type { CpuProfileSummary, EfficiencyInput, EfficiencyReport, OperationScopes, RunTrace, TraceSpan } from './contract.js';
import { summarizeCpuProfile } from './cpuProfile.js';
import { analyzeRunEfficiency, EFFICIENCY_RULES } from './registry.js';
import { orchestrationMs, orchestrationP50Ms } from './rules/orchestrationShare.js';

const CARDINALITY = 'efficiency.cardinality-exceeded';
const UNDECLARED = 'efficiency.undeclared-operation';
const SINK = 'efficiency.sink-write-amplification';
const ORCHESTRATION = 'efficiency.orchestration-share';
const HOTSPOT = 'efficiency.hotspot';

const SCOPES: OperationScopes = {
    start: 'invocation',
    compose: 'invocation',
    opening: 'run',
    kernel: 'turn',
    'kernel.model_request': 'turn',
    settle: 'step',
    'dispatch.guard_check': 'call',
    work: 'unbounded',
};

const span = (stage: string, ms: number, extra: Partial<TraceSpan> = {}): TraceSpan => ({ stage, ms, ...extra });
const times = (n: number, make: (i: number) => TraceSpan): TraceSpan[] => Array.from({ length: n }, (_, i) => make(i));

/** A healthy 6-step, 6-turn, 1-invocation run: start/compose/opening once, one kernel + model request per turn, one settle per step. */
function healthyTrace(): RunTrace {
    return {
        steps: 6,
        turns: 6,
        calls: 0,
        invocations: 1,
        telemetryWrites: 1,
        spans: [
            span('start', 40),
            span('compose', 25),
            span('opening', 10),
            ...times(6, (i) => span('kernel', 300, { turn: i })),
            ...times(6, (i) => span('kernel', 250, { op: 'model_request', model: true, turn: i })),
            ...times(6, (i) => span('settle', 5, { step: i })),
        ],
    };
}

const findingsOf = (report: EfficiencyReport, ruleId: string) => report.findings.filter((f) => f.ruleId === ruleId);
const unmeasuredOf = (report: EfficiencyReport, ruleId: string) => report.unmeasured.filter((u) => u.ruleId === ruleId);

describe('analyzeRunEfficiency — registry', () => {
    it('with no inputs every rule is unmeasured with a missing:<field> reason, never a pass', () => {
        const report = analyzeRunEfficiency({});
        expect(report.findings).toEqual([]);
        expect(report.measured).toEqual([]);
        expect(report.unmeasured.map((u) => u.ruleId)).toEqual([...EFFICIENCY_RULES.map((r) => r.id)].sort());
        expect(report.unmeasured.every((u) => u.reason.startsWith('missing:'))).toBe(true);
    });
});

describe('efficiency.cardinality-exceeded', () => {
    it('pass: every operation within its scope count', () => {
        const report = analyzeRunEfficiency({ trace: healthyTrace(), scopes: SCOPES });
        expect(findingsOf(report, CARDINALITY)).toEqual([]);
        expect(report.measured).toContain(CARDINALITY);
    });

    it('fail: a step-scoped operation running more than once per step', () => {
        const trace = { ...healthyTrace(), spans: [...healthyTrace().spans, span('settle', 5, { step: 0 })] };
        const [f] = findingsOf(analyzeRunEfficiency({ trace, scopes: SCOPES }), CARDINALITY);
        expect(f).toMatchObject({ location: 'settle', severity: 'error', confidence: 'measured', params: { scope: 'step', observed: 7, allowed: 6 } });
    });

    it('a run-scoped operation runs exactly once, however many invocations the run spanned', () => {
        const trace = { ...healthyTrace(), invocations: 2, spans: [...healthyTrace().spans, span('opening', 10)] };
        const found = findingsOf(analyzeRunEfficiency({ trace, scopes: SCOPES }), CARDINALITY);
        expect(found.map((f) => [f.location, f.params])).toEqual([['opening', { scope: 'run', observed: 2, allowed: 1 }]]);
    });

    it('unmeasured: an absent invocation count leaves invocation-scoped operations unmeasured', () => {
        const { invocations: _invocations, ...trace } = healthyTrace();
        const report = analyzeRunEfficiency({ trace, scopes: SCOPES });
        expect(unmeasuredOf(report, CARDINALITY)).toEqual([
            { ruleId: CARDINALITY, reason: 'count-absent:invocation', location: 'compose' },
            { ruleId: CARDINALITY, reason: 'count-absent:invocation', location: 'start' },
        ]);
        expect(report.measured).not.toContain(CARDINALITY);
    });

    it('unmeasured: an absent scope count leaves that operation unmeasured and the rule out of measured', () => {
        const { steps: _steps, ...trace } = healthyTrace();
        const report = analyzeRunEfficiency({ trace, scopes: SCOPES });
        expect(unmeasuredOf(report, CARDINALITY)).toEqual([{ ruleId: CARDINALITY, reason: 'count-absent:step', location: 'settle' }]);
        expect(report.measured).not.toContain(CARDINALITY);
    });

    it('unmeasured: no scopes at all', () => {
        const report = analyzeRunEfficiency({ trace: healthyTrace() });
        expect(unmeasuredOf(report, CARDINALITY)).toEqual([{ ruleId: CARDINALITY, reason: 'missing:scopes' }]);
    });
});

describe('efficiency.undeclared-operation', () => {
    it('pass: every span key is declared', () => {
        const report = analyzeRunEfficiency({ trace: healthyTrace(), scopes: SCOPES });
        expect(findingsOf(report, UNDECLARED)).toEqual([]);
        expect(report.measured).toContain(UNDECLARED);
    });

    it('fail: one finding per undeclared key, keyed stage.op, with its count', () => {
        const trace = { ...healthyTrace(), spans: [...healthyTrace().spans, ...times(3, () => span('surface', 2, { op: 'host_policy_gates' }))] };
        const found = findingsOf(analyzeRunEfficiency({ trace, scopes: SCOPES }), UNDECLARED);
        expect(found.map((f) => [f.location, f.params])).toEqual([['surface.host_policy_gates', { count: 3 }]]);
    });

    it('unmeasured: no trace', () => {
        expect(unmeasuredOf(analyzeRunEfficiency({ scopes: SCOPES }), UNDECLARED)).toEqual([{ ruleId: UNDECLARED, reason: 'missing:trace' }]);
    });
});

describe('efficiency.sink-write-amplification', () => {
    it('pass: one telemetry write per run (the default budget)', () => {
        const report = analyzeRunEfficiency({ trace: healthyTrace() });
        expect(findingsOf(report, SINK)).toEqual([]);
        expect(report.measured).toContain(SINK);
    });

    it('fail: more writes than the budget; a raised budget passes the same run', () => {
        const trace = { ...healthyTrace(), telemetryWrites: 3 };
        expect(findingsOf(analyzeRunEfficiency({ trace }), SINK).map((f) => f.params)).toEqual([{ observed: 3, budget: 1 }]);
        expect(findingsOf(analyzeRunEfficiency({ trace, budgets: { telemetryWritesPerRun: 3 } }), SINK)).toEqual([]);
    });

    it('unmeasured: absent telemetryWrites is not 0', () => {
        const { telemetryWrites: _writes, ...trace } = healthyTrace();
        const report = analyzeRunEfficiency({ trace });
        expect(unmeasuredOf(report, SINK)).toEqual([{ ruleId: SINK, reason: 'telemetry-writes-absent' }]);
        expect(report.measured).not.toContain(SINK);
    });
});

describe('efficiency.orchestration-share', () => {
    // Top-level: start 40 + compose 25 + opening 10 + kernel 6×300 + settle 6×5 = 1905; model 6×250 = 1500 ⇒ orchestration 405.
    it('orchestrationMs sums top-level spans only, minus model time', () => {
        expect(orchestrationMs(healthyTrace())).toBe(405);
        expect(orchestrationMs({ spans: [span('kernel', 10, { op: 'model_request', model: true })] })).toBeUndefined();
    });

    it('orchestrationP50Ms is the median over runs, skipping runs with no top-level span', () => {
        const run = (ms: number) => ({ spans: [span('compose', ms)] });
        expect(orchestrationP50Ms([run(500), run(100), run(350), { spans: [] }])).toBe(350);
        expect(orchestrationP50Ms([])).toBeUndefined();
    });

    it('pass: within budget', () => {
        const report = analyzeRunEfficiency({ trace: healthyTrace(), budgets: { orchestrationP50Ms: 500 } });
        expect(findingsOf(report, ORCHESTRATION)).toEqual([]);
        expect(report.measured).toContain(ORCHESTRATION);
    });

    it('fail: over budget', () => {
        const found = findingsOf(analyzeRunEfficiency({ trace: healthyTrace(), budgets: { orchestrationP50Ms: 300 } }), ORCHESTRATION);
        expect(found.map((f) => [f.location, f.params])).toEqual([['run', { observedMs: 405, budgetMs: 300 }]]);
    });

    it('unmeasured: no budgets, a budget object without the orchestration budget, or no top-level span', () => {
        expect(unmeasuredOf(analyzeRunEfficiency({ trace: healthyTrace() }), ORCHESTRATION)[0]?.reason).toBe('missing:budgets');
        expect(unmeasuredOf(analyzeRunEfficiency({ trace: healthyTrace(), budgets: {} }), ORCHESTRATION)[0]?.reason).toBe('budget-absent');
        const opsOnly = { spans: [span('kernel', 10, { op: 'model_request', model: true })] };
        expect(unmeasuredOf(analyzeRunEfficiency({ trace: opsOnly, budgets: { orchestrationP50Ms: 1 } }), ORCHESTRATION)[0]?.reason).toBe('no-top-level-spans');
    });
});

describe('efficiency.hotspot', () => {
    const PROFILE: CpuProfileSummary = {
        totalSamples: 1000,
        selfByModule: [
            { module: 'node_modules/x/index.js', samples: 895, share: 0.895 },
            { module: 'packages/agent-run/src/telemetry/workflowMetrics.ts', samples: 105, share: 0.105 },
        ],
        selfByFunction: [],
    };

    it('pass: under budget', () => {
        // Every module is under a budgeted prefix, so the rule judged all of it and is measured.
        const report = analyzeRunEfficiency({ profile: PROFILE, budgets: { hotspotSelfShare: { 'packages/agent-run/': 0.2, 'node_modules/': 1 } } });
        expect(findingsOf(report, HOTSPOT)).toEqual([]);
        expect(report.measured).toContain(HOTSPOT);
    });

    it('fail: over budget; the longest matching prefix decides', () => {
        const over = analyzeRunEfficiency({ profile: PROFILE, budgets: { hotspotSelfShare: { 'packages/': 0.01 } } });
        expect(findingsOf(over, HOTSPOT).map((f) => f.location)).toEqual(['packages/agent-run/src/telemetry/workflowMetrics.ts']);
        const longer = analyzeRunEfficiency({ profile: PROFILE, budgets: { hotspotSelfShare: { 'packages/': 0.01, 'packages/agent-run/src/telemetry/': 0.2 } } });
        expect(findingsOf(longer, HOTSPOT)).toEqual([]);
    });

    it('unmeasured: no profile, or no share budgets', () => {
        expect(unmeasuredOf(analyzeRunEfficiency({ budgets: { hotspotSelfShare: { 'packages/': 0.05 } } }), HOTSPOT)[0]?.reason).toBe('missing:profile');
        expect(unmeasuredOf(analyzeRunEfficiency({ profile: PROFILE, budgets: {} }), HOTSPOT)[0]?.reason).toBe('budget-absent');
        expect(unmeasuredOf(analyzeRunEfficiency({ profile: PROFILE, budgets: { hotspotSelfShare: {} } }), HOTSPOT)[0]?.reason).toBe('budget-absent');
    });
});

describe('regression: the measured wasted work is found automatically', () => {
    it('regression: (a) start and compose running on every step of a 6-step, 1-invocation run are both cardinality-exceeded', () => {
        const base = healthyTrace();
        const spans = [
            ...base.spans.filter((s) => s.stage !== 'start' && s.stage !== 'compose'),
            ...times(6, (i) => span('start', 40, { step: i })),
            ...times(6, (i) => span('compose', 25, { step: i })),
        ];
        const once: RunTrace = { ...base, invocations: 1, spans };
        const found = findingsOf(analyzeRunEfficiency({ trace: once, scopes: SCOPES }), CARDINALITY);
        expect(found.map((f) => [f.location, f.severity, f.params])).toEqual([
            ['compose', 'error', { scope: 'invocation', observed: 6, allowed: 1 }],
            ['start', 'error', { scope: 'invocation', observed: 6, allowed: 1 }],
        ]);
        // The same spans from a durable host that was invoked 6 times (once per checkpoint tick) are within scope.
        const sixInvocations: RunTrace = { ...base, invocations: 6, spans };
        expect(findingsOf(analyzeRunEfficiency({ trace: sixInvocations, scopes: SCOPES }), CARDINALITY)).toEqual([]);
    });

    it('regression: (b) 69 telemetry writes for one run is sink-write-amplification', () => {
        const found = findingsOf(analyzeRunEfficiency({ trace: { ...healthyTrace(), telemetryWrites: 69 } }), SINK);
        expect(found.map((f) => f.params)).toEqual([{ observed: 69, budget: 1 }]);
    });

    it('regression: (c) workflowMetrics.ts at 10.5% of CPU self time against a 5% budget is a hotspot', () => {
        const metricsUrl = 'file:///C:/code/agentic/Builderforce.ai/packages/agent-run/src/telemetry/workflowMetrics.ts';
        const profile = summarizeCpuProfile({
            nodes: [
                { id: 1, callFrame: { functionName: 'closeSpan', url: metricsUrl, lineNumber: 120 } },
                { id: 2, callFrame: { functionName: 'model', url: 'file:///C:/code/agentic/node_modules/sdk/index.js', lineNumber: 3 } },
            ],
            samples: [...Array<number>(105).fill(1), ...Array<number>(895).fill(2)],
        });
        const found = findingsOf(analyzeRunEfficiency({ profile, budgets: { hotspotSelfShare: { 'packages/agent-run/src/telemetry/': 0.05 } } }), HOTSPOT);
        expect(found.map((f) => [f.location, f.params])).toEqual([
            ['packages/agent-run/src/telemetry/workflowMetrics.ts', { share: 0.105, budget: 0.05, prefix: 'packages/agent-run/src/telemetry/' }],
        ]);
    });
});

describe('determinism', () => {
    it('a shuffled span order gives an identical report', () => {
        const base = healthyTrace();
        const spans: TraceSpan[] = [
            ...base.spans,
            span('compose', 0.1), span('start', 0.2), span('work', 0.3), span('surface', 0.7, { op: 'host_directives' }),
        ];
        const input = (s: readonly TraceSpan[]): EfficiencyInput => ({
            trace: { ...base, telemetryWrites: 5, spans: s },
            scopes: SCOPES,
            budgets: { orchestrationP50Ms: 1 },
        });
        // A fixed permutation: reversed, then rotated by 7, then every other element first.
        const reversed = [...spans].reverse();
        const rotated = [...reversed.slice(7), ...reversed.slice(0, 7)];
        const shuffled = [...rotated.filter((_, i) => i % 2 === 0), ...rotated.filter((_, i) => i % 2 === 1)];
        const a = analyzeRunEfficiency(input(spans));
        const b = analyzeRunEfficiency(input(shuffled));
        expect(b).toEqual(a);
        expect(JSON.stringify(b)).toBe(JSON.stringify(a));
        expect(a.findings.length).toBeGreaterThan(0);
    });
});
